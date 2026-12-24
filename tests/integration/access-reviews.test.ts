/** Periodic access reviews: starting, confirming and finishing (US-214 to US-216). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { accessList, getRequest } from "@/modules/access-requests/queries";
import { recordRemoved } from "@/modules/access-requests/service";
import { getReview, listReviews, type ReviewView } from "@/modules/access-reviews/queries";
import {
  cancelReview,
  closeReview,
  decideAccess,
  startReview,
  type ItemDecision,
  type NewReview,
} from "@/modules/access-reviews/service";
import { ALL_SWITCHES, effectiveSwitches } from "@/modules/platform/features/catalogue";
import { createTenant, setTenantFeatures } from "@/modules/platform/tenants/service";
import { withTenant } from "@/server/db";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const as = (userId: string) => ({ actorUserId: userId, ipAddress: null });
const FUTURE = "2099-01-31";

type Name = "worker" | "peer" | "boss" | "owner" | "iam";
const ROLE: Record<Name, string> = {
  worker: "employee",
  peer: "employee",
  boss: "manager",
  owner: "manager",
  iam: "iam_admin",
};

let tenantId: string;
let otherTenantId: string;
let organisationId: string;
let platformId: string;
const user = {} as Record<Name, string>;
const employee = {} as Record<Name, string>;

async function makeTenant(name: string) {
  const r = await createTenant(
    {
      name: `${name} ${RUN}`,
      slug: `${name}-${RUN}`,
      organisationName: `${name} ${RUN}`,
      adminName: `${name} Admin`,
      adminEmail: email(`${name}-admin`),
    },
    as(platformId),
  );
  if (!r.ok) throw new Error("tenant not created");
  return r.tenantId;
}

/** A member linked to an employee record. */
async function makePerson(name: Name, managerId: string | null) {
  const role = await db.role.findUniqueOrThrow({
    where: { tenantId_key: { tenantId, key: ROLE[name] } },
  });
  const u = await db.user.create({
    data: { email: email(name), displayName: name, status: "ACTIVE", passwordHash: "x" },
  });
  const m = await db.membership.create({
    data: { tenantId, userId: u.id, status: "ACTIVE", roles: { create: { roleId: role.id } } },
  });
  const e = await db.employee.create({
    data: {
      tenantId,
      organisationId,
      employeeNumber: `E-${name}`,
      firstName: name,
      lastName: "Test",
      startDate: new Date("2024-01-15"),
      managerId,
      membershipId: m.id,
    },
  });
  user[name] = u.id;
  employee[name] = e.id;
}

const makeApp = async (ownerId: string | null = employee.owner) =>
  (
    await db.application.create({
      data: { tenantId, organisationId, name: `App ${randomUUID()}`, ownerId },
    })
  ).id;

/** Access as it is after a request was approved and carried out. */
const give = async (who: Name, applicationId: string) =>
  (
    await db.accessRequest.create({
      data: {
        tenantId,
        applicationId,
        employeeId: employee[who],
        requestedById: user[who],
        reason: "For my work",
        status: "APPROVED",
        provisioning: "PROVIDED",
        providedAt: new Date(),
      },
    })
  ).id;

const start = (over: Partial<NewReview> = {}) =>
  startReview(
    tenantId,
    {
      name: "Quarterly",
      reviewer: "MANAGER",
      applicationId: null,
      dueDate: FUTURE,
      repeatMonths: null,
      ...over,
    },
    as(user.iam),
  );
async function started(over: Partial<NewReview> = {}) {
  const r = await start(over);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}
const see = (who: Name, id: string, view: ReviewView = "all") =>
  getReview(tenantId, { id, userId: user[who], view });
const itemOf = async (reviewId: string, requestId: string) =>
  db.accessReviewItem.findUniqueOrThrow({
    where: { reviewId_requestId: { reviewId, requestId } },
  });
async function decide(
  who: Name,
  reviewId: string,
  requestId: string,
  decision: "KEEP" | "REMOVE",
  over: Partial<ItemDecision> = {},
) {
  const item = await itemOf(reviewId, requestId);
  return decideAccess(
    tenantId,
    {
      reviewId,
      decisions: [{ itemId: item.id, seen: item.decision, decision, comment: null, ...over }],
    },
    as(user[who]),
  );
}
const toRemove = async () =>
  (await accessList(tenantId, { view: "remove" })).requests.map((r) => r.id);

beforeAll(async () => {
  platformId = (
    await db.user.create({
      data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
    })
  ).id;
  tenantId = await makeTenant("rev");
  otherTenantId = await makeTenant("rev-other");
  organisationId = (await db.organisation.findFirstOrThrow({ where: { tenantId } })).id;
  await setTenantFeatures({ tenantId, keys: [...ALL_SWITCHES] }, as(platformId));
  await makePerson("boss", null);
  await makePerson("owner", null);
  await makePerson("iam", null);
  await makePerson("worker", employee.boss);
  await makePerson("peer", employee.boss);
}, 60_000);

/** Every test starts without access or reviews. */
beforeEach(async () => {
  await db.accessReview.deleteMany({ where: { tenantId } });
  await db.accessRequest.deleteMany({ where: { tenantId } });
  await db.notification.deleteMany({ where: { tenantId } });
});

afterAll(async () => {
  const tenantIds = [tenantId, otherTenantId].filter(Boolean);
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  await purgeAuditEvents({
    OR: [{ tenantId: { in: tenantIds } }, { actorUserId: { in: users.map((u) => u.id) } }],
  });
  await db.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  await disconnect();
});

describe("starting a review (US-214)", () => {
  it("covers given access once, and tells each person who confirms once", async () => {
    const [a, b] = [await makeApp(), await makeApp()];
    await give("worker", a);
    await give("worker", b);
    await give("peer", a);
    const gone = await give("peer", b);
    await recordRemoved(tenantId, { requestId: gone, reason: "Moved" }, as(user.iam));
    await db.notification.deleteMany({ where: { tenantId } });

    expect(await start()).toMatchObject({ ok: true, count: 3 });
    const sent = await db.notification.findMany({ where: { tenantId } });
    expect(sent.map((n) => [n.recipientUserId, n.type])).toEqual([
      [user.boss, "access_review.started"],
    ]);
    // Everything is in an open review now.
    expect(await start()).toMatchObject({ error: "nothing_to_review" });
    await give("owner", b);
    expect(await start({ applicationId: a })).toMatchObject({ error: "nothing_to_review" });
    expect(await start({ applicationId: b })).toMatchObject({ ok: true, count: 1 });
  });

  it("leaves out access that is already to be removed", async () => {
    const app = await makeApp();
    await give("worker", app);
    const flagged = await give("peer", app);
    await db.accessRequest.update({
      where: { id: flagged },
      data: { removalRequestedAt: new Date() },
    });
    expect(await start()).toMatchObject({ ok: true, count: 1 });
  });

  it("refuses past dates, unknown applications and reviewers the organisation lacks", async () => {
    await give("worker", await makeApp());
    expect(await start({ dueDate: "2020-01-01" })).toMatchObject({ error: "due_in_past" });
    expect(await start({ applicationId: randomUUID() })).toMatchObject({
      error: "application_not_found",
    });
    const set = (...off: string[]) =>
      setTenantFeatures(
        { tenantId, keys: [...effectiveSwitches(ALL_SWITCHES.filter((k) => !off.includes(k)))] },
        as(platformId),
      );
    try {
      await set("employees.reporting_lines");
      expect(await start()).toMatchObject({ error: "reviewer_unavailable" });
      await set("access_requests.reviews");
      expect(await start()).toMatchObject({ error: "feature_off" });
    } finally {
      await set();
    }
  });
});

describe("confirming access (US-215)", () => {
  it("shows managers only their people, and saves several decisions", async () => {
    const app = await makeApp();
    const mine = [await give("worker", app), await give("peer", app)];
    const other = await give("owner", app);
    const id = await started();

    expect((await see("boss", id))?.items.map((i) => i.requestId).sort()).toEqual(mine.sort());
    expect(await see("owner", id)).toBeNull();
    expect(await see("peer", id)).toBeNull();
    expect((await listReviews(tenantId, user.owner)).reviews).toEqual([]);
    expect((await listReviews(tenantId, user.boss)).reviews[0]).toMatchObject({ forMe: 2 });
    // The owner has no manager, so the administrator confirms.
    const admin = await see("iam", id, "todo");
    expect(admin?.items.map((i) => [i.requestId, i.stepIn])).toEqual([[other, false]]);
    expect(admin?.waiting).toEqual([
      { who: "boss", count: 2 },
      { who: "Access administrators", count: 1 },
    ]);

    const [keep, remove] = [await itemOf(id, mine[0]), await itemOf(id, mine[1])];
    expect(
      await decideAccess(
        tenantId,
        {
          reviewId: id,
          decisions: [
            { itemId: keep.id, seen: "PENDING", decision: "KEEP", comment: null },
            { itemId: remove.id, seen: "PENDING", decision: "REMOVE", comment: "Changed job" },
          ],
        },
        as(user.boss),
      ),
    ).toEqual({ ok: true, saved: 2 });
    expect(await toRemove()).toEqual([mine[1]]);
    expect(await decide("iam", id, other, "KEEP")).toMatchObject({ saved: 1 });
    expect((await itemOf(id, other)).byAdministrator).toBe(true);
    expect((await see("iam", id))?.counts).toMatchObject({ kept: 2, toRemove: 1, undecided: 0 });

    const told = await db.notification.findMany({
      where: { tenantId, type: "access_review.to_remove", recipientUserId: user.iam },
    });
    expect(told.map((n) => n.title)).toEqual(["Access to remove: 1"]);
    const request = await getRequest(tenantId, { id: mine[1], userId: user.iam, canProvide: true });
    expect(request).toMatchObject({
      removalReason: "Changed job",
      reviews: [{ review: "Quarterly", decision: "REMOVE", by: "boss" }],
    });
    const audit = await db.auditEvent.findMany({
      where: { tenantId, entityId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(audit.map((a) => [a.action, a.actorUserId])).toEqual([
      ["access_review.started", user.iam],
      ["access_review.kept", user.boss],
      ["access_review.marked_for_removal", user.boss],
      ["access_review.kept", user.iam],
    ]);
  });

  it("asks owners about their applications, but never about their own access", async () => {
    const app = await makeApp();
    const theirs = await give("owner", app);
    const worker = await give("worker", app);
    const admins = await give("iam", app);
    const id = await started({ reviewer: "OWNER" });
    expect((await see("owner", id, "todo"))?.items.map((i) => i.requestId).sort()).toEqual(
      [worker, admins].sort(),
    );
    expect(await decide("owner", id, theirs, "KEEP")).toMatchObject({ error: "own_access" });
    // An administrator cannot confirm their own access either.
    expect(await decide("iam", id, admins, "KEEP", { comment: "Mine" })).toMatchObject({
      error: "own_access",
    });
    expect(await decide("peer", id, worker, "KEEP")).toMatchObject({ error: "not_found" });
    expect(await decide("iam", id, theirs, "KEEP")).toMatchObject({ ok: true });
  });

  it("lets administrators step in only with a comment", async () => {
    const access = await give("worker", await makeApp());
    const id = await started();
    expect((await see("iam", id, "others"))?.items[0]).toMatchObject({ can: true, stepIn: true });
    expect(await decide("iam", id, access, "KEEP")).toMatchObject({ error: "comment_required" });
    expect(await decide("iam", id, access, "KEEP", { comment: "Boss is away" })).toMatchObject({
      ok: true,
    });
    expect((await see("iam", id))?.items[0]).toMatchObject({ by: "iam", byAdministrator: true });
  });

  it("can be changed until the end, without overwriting a newer decision", async () => {
    const access = await give("worker", await makeApp());
    const id = await started();
    expect(await decide("boss", id, access, "REMOVE")).toMatchObject({ saved: 1 });
    // An old page says "undecided"; saving the same decision twice is harmless.
    expect(await decide("boss", id, access, "KEEP", { seen: "PENDING" })).toMatchObject({
      error: "changed_meanwhile",
    });
    expect(await decide("boss", id, access, "REMOVE", { seen: "PENDING" })).toMatchObject({
      saved: 0,
    });
    expect(await toRemove()).toEqual([access]);
    expect(await decide("boss", id, access, "KEEP")).toMatchObject({ saved: 1 });
    expect(await toRemove()).toEqual([]);

    await decide("boss", id, access, "REMOVE");
    await recordRemoved(tenantId, { requestId: access, reason: "Done" }, as(user.iam));
    expect(await decide("boss", id, access, "KEEP")).toMatchObject({ error: "changed_meanwhile" });
  });

  it("saves nothing when one decision is refused, or it belongs to another review", async () => {
    const [a, b] = [await makeApp(), await makeApp()];
    const mine = await give("worker", a);
    const elsewhere = await give("peer", b);
    const id = await started({ applicationId: a });
    const otherReview = await started({ applicationId: b });
    const items = [await itemOf(id, mine), await itemOf(otherReview, elsewhere)];
    expect(
      await decideAccess(
        tenantId,
        {
          reviewId: id,
          decisions: items.map((i) => ({
            itemId: i.id,
            seen: "PENDING",
            decision: "REMOVE",
            comment: null,
          })),
        },
        as(user.boss),
      ),
    ).toMatchObject({ error: "not_found" });
    expect((await itemOf(id, mine)).decision).toBe("PENDING");
    expect(await toRemove()).toEqual([]);
  });

  it("does not keep access to a retired application", async () => {
    const app = await makeApp();
    const access = await give("worker", app);
    const id = await started();
    await db.application.update({ where: { id: app }, data: { status: "RETIRED" } });
    expect(await decide("boss", id, access, "KEEP")).toMatchObject({ error: "cannot_keep" });
    expect(await decide("boss", id, access, "REMOVE")).toMatchObject({ ok: true });
  });

  it("stops asking about access that was removed meanwhile", async () => {
    const access = await give("worker", await makeApp());
    const id = await started();
    await recordRemoved(tenantId, { requestId: access, reason: "Moved" }, as(user.iam));
    expect((await see("iam", id))?.counts).toMatchObject({ gone: 1, undecided: 0, toRemove: 0 });
    expect(
      await closeReview(tenantId, { reviewId: id, confirmUndecided: false }, as(user.iam)),
    ).toEqual({ ok: true, notConfirmed: 0 });
  });
});

describe("finishing a review (US-216)", () => {
  it("closes with undecided access to be removed, only when confirmed", async () => {
    const app = await makeApp();
    const kept = await give("worker", app);
    const undecided = await give("peer", app);
    const id = await started({ repeatMonths: 3 });
    await decide("boss", id, kept, "KEEP");
    const close = (confirmUndecided: boolean) =>
      closeReview(tenantId, { reviewId: id, confirmUndecided }, as(user.iam));
    expect(await close(false)).toMatchObject({ error: "confirm_undecided" });
    expect(await toRemove()).toEqual([]);
    expect(await close(true)).toEqual({ ok: true, notConfirmed: 1 });
    expect(await toRemove()).toEqual([undecided]);
    expect(await close(true)).toMatchObject({ error: "review_ended" });
    expect(await decide("boss", id, kept, "REMOVE")).toMatchObject({ error: "review_ended" });

    // The next one is announced to administrators only.
    expect((await listReviews(tenantId, user.iam)).next.map((n) => n.from)).toEqual([id]);
    expect((await listReviews(tenantId, user.boss)).next).toEqual([]);
  });

  it("cancels with a reason and leaves undecided access alone", async () => {
    const app = await makeApp();
    const removed = await give("worker", app);
    await give("peer", app);
    const id = await started();
    await decide("boss", id, removed, "REMOVE");
    const cancel = (reason: string | null) =>
      cancelReview(tenantId, { reviewId: id, reason }, as(user.iam));
    expect(await cancel(null)).toMatchObject({ error: "comment_required" });
    expect(await cancel("Wrong scope")).toEqual({ ok: true });
    expect(await toRemove()).toEqual([removed]);
    // What was undecided can go into a new review.
    expect(await start()).toMatchObject({ ok: true, count: 1 });
  });

  it("is invisible to other organisations, also in the database", async () => {
    const access = await give("worker", await makeApp());
    const id = await started();
    expect(await getReview(otherTenantId, { id, userId: user.iam, view: "all" })).toBeNull();
    await setTenantFeatures({ tenantId: otherTenantId, keys: [...ALL_SWITCHES] }, as(platformId));
    expect(
      await closeReview(otherTenantId, { reviewId: id, confirmUndecided: true }, as(user.iam)),
    ).toMatchObject({ error: "not_found" });
    const seen = await withTenant(otherTenantId, async (tx) => [
      await tx.accessReview.count(),
      await tx.accessReviewItem.count(),
    ]);
    expect(seen).toEqual([0, 0]);
    expect((await itemOf(id, access)).decision).toBe("PENDING");
  });
});
