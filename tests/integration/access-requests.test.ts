/**
 * Accounts linked to employees, access policies, requests, approvals and access
 * (US-209 to US-213).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  accessList,
  getRequest,
  myRequests,
  requestableApplications,
  requestsToDecide,
} from "@/modules/access-requests/queries";
import {
  cancelRequest,
  decideRequest,
  recordProvided,
  recordRemoved,
  setAccessPolicy,
  submitRequest,
} from "@/modules/access-requests/service";
import { createApplication, updateApplication } from "@/modules/applications/service";
import {
  accountChoices,
  countMatchingAccounts,
  linkAccount,
  linkMatchingAccounts,
} from "@/modules/employees/accounts";
import {
  createEmployee,
  getEmployee,
  updateEmployee,
  type EmployeeInput,
} from "@/modules/employees/service";
import { ALL_SWITCHES } from "@/modules/platform/features/catalogue";
import { createTenant, setTenantFeatures } from "@/modules/platform/tenants/service";
import { changeMember } from "@/modules/platform/users/service";
import { withTenant } from "@/server/db";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const as = (userId: string) => ({ actorUserId: userId, ipAddress: null });

type Name = "worker" | "peer" | "boss" | "owner" | "backup" | "iam";
const ROLE: Record<Name, string> = {
  worker: "employee",
  peer: "employee",
  boss: "manager",
  owner: "manager",
  backup: "manager",
  iam: "iam_admin",
};

let tenantId: string;
let otherTenantId: string;
let platformId: string;
let adminId: string;
const user = {} as Record<Name, string>;
const employee = {} as Record<Name, string>;
const input = {} as Record<Name, EmployeeInput>;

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

async function makeMember(name: string, roleKey: string) {
  const role = await db.role.findUniqueOrThrow({
    where: { tenantId_key: { tenantId, key: roleKey } },
  });
  const m = await db.membership.create({
    data: {
      tenant: { connect: { id: tenantId } },
      status: "ACTIVE",
      user: {
        create: { email: email(name), displayName: name, status: "ACTIVE", passwordHash: "x" },
      },
      roles: { create: { roleId: role.id } },
    },
  });
  return m.userId;
}

async function makeEmployee(name: string, over: Partial<EmployeeInput> = {}) {
  const v: EmployeeInput = {
    employeeNumber: `E-${name}-${RUN}`,
    firstName: name,
    lastName: "Test",
    workEmail: null,
    jobTitle: null,
    employmentType: "FULL_TIME",
    status: "ACTIVE",
    startDate: "2024-01-15",
    exitDate: null,
    departmentId: null,
    locationId: null,
    managerId: null,
    ...over,
  };
  const r = await createEmployee(tenantId, v, as(adminId));
  if (!r.ok) throw new Error(r.error);
  return { id: r.id, input: v };
}

const LEFT = { status: "EXITED", exitDate: "2025-06-30" } as const;

/** An application owned by `owner` with `backup`, unless said otherwise. */
async function makeApp(over: { ownerId?: string | null; backupOwnerId?: string | null } = {}) {
  const v = {
    name: `App ${randomUUID().slice(0, 8)}`,
    description: null,
    category: "OTHER" as const,
    vendor: null,
    url: null,
    criticality: "MEDIUM" as const,
    status: "ACTIVE" as const,
    ownerId: employee.owner,
    backupOwnerId: employee.backup,
    ...over,
  };
  const r = await createApplication(tenantId, v, as(adminId));
  if (!r.ok) throw new Error(r.error);
  return { id: r.id, input: v };
}

const ask = (who: Name, applicationId: string) =>
  submitRequest(tenantId, { applicationId, reason: "I need it for my work" }, as(user[who]));
async function asked(who: Name, applicationId: string) {
  const r = await ask(who, applicationId);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}
const decide = (
  who: string,
  requestId: string,
  kind: "MANAGER" | "OWNER" | "ADMIN",
  approve = true,
  comment: string | null = null,
) => decideRequest(tenantId, { requestId, kind, approve, comment }, as(who));
const see = (who: string, id: string, canProvide = false) =>
  getRequest(tenantId, { id, userId: who, canProvide });
const notified = async (requestId: string) =>
  (
    await db.notification.findMany({
      where: { link: `/app/requests/${requestId}` },
      orderBy: { createdAt: "asc" },
    })
  ).map((n) => [n.recipientUserId, n.type.replace("access_request.", "")]);
/** A request approved by both people. */
async function approved(who: Name = "worker") {
  const app = await makeApp();
  const id = await asked(who, app.id);
  expect(await decide(user.boss, id, "MANAGER")).toMatchObject({ outcome: "next" });
  expect(await decide(user.owner, id, "OWNER")).toMatchObject({ outcome: "approved" });
  return { id, app };
}

beforeAll(async () => {
  const p = await db.user.create({
    data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  platformId = p.id;
  tenantId = await makeTenant("req");
  otherTenantId = await makeTenant("req-other");
  adminId = (await db.user.findUniqueOrThrow({ where: { email: email("req-admin") } })).id;
  for (const name of Object.keys(ROLE) as Name[]) user[name] = await makeMember(name, ROLE[name]);
  for (const name of ["boss", "owner", "backup", "iam", "worker", "peer"] as const) {
    const managerId = name === "worker" || name === "peer" ? employee.boss : null;
    const made = await makeEmployee(name, { managerId, workEmail: email(name) });
    employee[name] = made.id;
    input[name] = made.input;
  }
}, 60_000);

beforeEach(async () => {
  await setTenantFeatures({ tenantId, keys: [...ALL_SWITCHES] }, as(platformId));
});

afterAll(async () => {
  const tenants = await db.tenant.findMany({ where: { slug: { endsWith: `-${RUN}` } } });
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  const tenantIds = tenants.map((t) => t.id);
  await purgeAuditEvents({
    OR: [{ tenantId: { in: tenantIds } }, { actorUserId: { in: users.map((u) => u.id) } }],
  });
  await db.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  await disconnect();
});

describe("sign-in accounts of employees (US-209)", () => {
  it("links matching emails only when asked, and only free accounts", async () => {
    expect(await ask("worker", (await makeApp()).id)).toEqual({ ok: false, error: "not_linked" });
    // A person who has left is not matched, even with the same email.
    const gone = await makeMember("gone", "employee");
    const goneEmployee = await makeEmployee("gone", { workEmail: email("gone"), ...LEFT });
    expect(await countMatchingAccounts(tenantId)).toBe(6);
    expect(await linkMatchingAccounts(tenantId, as(adminId))).toBe(6);
    expect(await linkMatchingAccounts(tenantId, as(adminId))).toBe(0);
    expect((await accountChoices(tenantId, employee.worker)).linked?.userId).toBe(user.worker);
    expect((await accountChoices(tenantId, goneEmployee.id)).linked).toBeNull();
    expect((await accountChoices(tenantId, goneEmployee.id)).options.map((o) => o.value)).toEqual(
      expect.arrayContaining([gone]),
    );
    expect((await getEmployee(tenantId, employee.worker))?.history[0].metadata).toEqual({
      before: { account: null },
      after: { account: email("worker") },
    });
  });

  it("refuses an account of someone else, or from another organisation", async () => {
    const link = (userId: string) =>
      linkAccount(tenantId, { employeeId: employee.peer, userId }, as(adminId));
    expect(await link(user.worker)).toEqual({ ok: false, error: "account_taken" });
    const stranger = await db.user.findUniqueOrThrow({
      where: { email: email("req-other-admin") },
    });
    expect(await link(stranger.id)).toEqual({ ok: false, error: "account_not_found" });
    expect(
      await linkAccount(
        otherTenantId,
        { employeeId: employee.peer, userId: null },
        as(stranger.id),
      ),
    ).toEqual({ ok: false, error: "not_found" });
    expect(await link(user.peer)).toEqual({ ok: true, changed: false });
  });

  it("drops the link when the member is removed", async () => {
    const temp = await makeMember("temp", "employee");
    const e = await makeEmployee("temp");
    await linkAccount(tenantId, { employeeId: e.id, userId: temp }, as(adminId));
    expect(
      await changeMember(
        { tenantId, userId: temp, change: "remove", reason: "No longer needed" },
        as(adminId),
      ),
    ).toEqual({ ok: true });
    expect((await db.employee.findUniqueOrThrow({ where: { id: e.id } })).membershipId).toBeNull();
  });
});

describe("requesting (US-210, US-211)", () => {
  it("goes to the manager, then the owner, then to be set up, telling each in turn", async () => {
    const app = await makeApp();
    const id = await asked("worker", app.id);
    expect(await notified(id)).toEqual([[user.boss, "approval_needed"]]);
    expect(await see(user.worker, id)).toMatchObject({
      own: true,
      status: "PENDING",
      provisioning: "NONE",
      waitingFor: ["boss"],
      can: { decide: false, cancel: true, provide: false },
    });
    // It is not the owner's turn yet.
    expect(await see(user.owner, id)).toBeNull();
    expect(await decide(user.owner, id, "OWNER")).toMatchObject({ error: "already_decided" });

    expect(await decide(user.boss, id, "MANAGER")).toMatchObject({ outcome: "next" });
    // Clicking twice does not decide the next step.
    expect(await decide(user.boss, id, "MANAGER")).toMatchObject({ error: "already_decided" });
    expect((await requestsToDecide(tenantId, user.backup)).map((r) => r.id)).toContain(id);
    expect(await decide(user.backup, id, "OWNER")).toMatchObject({ outcome: "approved" });

    expect(await see(user.worker, id)).toMatchObject({ status: "APPROVED", provisioning: "TO_DO" });
    const sent = await notified(id);
    expect(sent).toEqual(
      expect.arrayContaining([
        [user.owner, "approval_needed"],
        [user.backup, "approval_needed"],
        [user.worker, "approved"],
        [user.iam, "to_provide"],
      ]),
    );
    const audit = await db.auditEvent.findMany({
      where: { entityId: id },
      orderBy: { createdAt: "asc" },
    });
    expect(audit.map((a) => [a.action, a.actorUserId])).toEqual([
      ["access_request.submitted", user.worker],
      ["access_request.approved", user.boss],
      ["access_request.approved", user.backup],
    ]);
  });

  it("allows one open request per application, even when sent twice at once", async () => {
    const app = await makeApp();
    const results = await Promise.all([ask("worker", app.id), ask("worker", app.id)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results).toContainEqual({ ok: false, error: "already_open" });
    const { applications } = await requestableApplications(tenantId, user.worker);
    expect(applications.map((a) => a.id)).not.toContain(app.id);
    // The database refuses a second one as well.
    const row = await db.accessRequest.findFirstOrThrow({ where: { applicationId: app.id } });
    await expect(
      db.accessRequest.create({
        data: {
          tenantId,
          employeeId: row.employeeId,
          applicationId: app.id,
          reason: "again",
          currentKind: "ADMIN",
        },
      }),
    ).rejects.toThrow();
  });

  it("respects the policy, retired applications and other organisations", async () => {
    const app = await makeApp();
    const policy = { requestable: false, managerApproval: false, ownerApproval: false };
    expect(await setAccessPolicy(tenantId, app.id, policy, as(adminId))).toMatchObject({
      changed: true,
    });
    expect(await ask("worker", app.id)).toMatchObject({ error: "application_unavailable" });
    // No approval chosen: an administrator decides, never nobody.
    await setAccessPolicy(tenantId, app.id, { ...policy, requestable: true }, as(adminId));
    const id = await asked("worker", app.id);
    expect((await notified(id)).map((n) => n[0])).toContain(user.iam);
    expect(await decide(user.boss, id, "ADMIN")).toMatchObject({ error: "not_found" });
    expect(await decide(user.iam, id, "ADMIN")).toMatchObject({ outcome: "approved" });

    const retired = await makeApp();
    await updateApplication(
      tenantId,
      retired.id,
      { ...retired.input, status: "RETIRED" },
      as(adminId),
    );
    expect(await ask("worker", retired.id)).toMatchObject({ error: "application_unavailable" });
    expect(
      await submitRequest(
        otherTenantId,
        { applicationId: app.id, reason: "hello" },
        as(user.worker),
      ),
    ).toMatchObject({ ok: false });
    expect(await getRequest(otherTenantId, { id, userId: user.iam, canProvide: true })).toBeNull();
  });

  it("is private to the people involved", async () => {
    const id = await asked("worker", (await makeApp()).id);
    expect(await see(user.peer, id)).toBeNull();
    expect(await decide(user.peer, id, "MANAGER")).toMatchObject({ error: "not_found" });
    expect(
      await cancelRequest(tenantId, { requestId: id, reason: "mine now" }, as(user.peer)),
    ).toMatchObject({ error: "not_found" });
    expect((await myRequests(tenantId, user.peer)).map((r) => r.id)).not.toContain(id);
    expect((await myRequests(tenantId, user.worker)).map((r) => r.id)).toContain(id);
    // The rows are invisible to another organisation in the database itself.
    const seen = await withTenant(otherTenantId, async (tx) => [
      await tx.accessRequest.count(),
      await tx.accessApproval.count(),
    ]);
    expect(seen).toEqual([0, 0]);
  });
});

describe("deciding (US-212)", () => {
  it("rejects only with a comment, and tells the employee why", async () => {
    const id = await asked("worker", (await makeApp()).id);
    expect(await decide(user.boss, id, "MANAGER", false)).toMatchObject({
      error: "comment_required",
    });
    expect(await decide(user.boss, id, "MANAGER", false, "Use the other tool")).toMatchObject({
      outcome: "rejected",
    });
    expect(await see(user.worker, id)).toMatchObject({ status: "REJECTED", provisioning: "NONE" });
    const n = await db.notification.findFirstOrThrow({
      where: { recipientUserId: user.worker, type: "access_request.rejected" },
      orderBy: { createdAt: "desc" },
    });
    expect(n.body).toBe("Use the other tool");
  });

  it("asks someone who is both manager and owner once", async () => {
    const app = await makeApp({ ownerId: employee.boss, backupOwnerId: null });
    const id = await asked("worker", app.id);
    expect(await decide(user.boss, id, "MANAGER")).toMatchObject({ outcome: "approved" });
    expect((await see(user.worker, id))?.steps.map((s) => [s.kind, s.status, s.by])).toEqual([
      ["MANAGER", "APPROVED", "boss"],
      ["OWNER", "APPROVED", "boss"],
    ]);
  });

  it("never lets anyone decide on their own request", async () => {
    // The owner asks for their own application; they have no manager.
    const app = await makeApp({ backupOwnerId: employee.backup });
    const id = await asked("owner", app.id);
    expect(await decide(user.owner, id, "MANAGER", true, "me")).toMatchObject({
      error: "own_request",
    });
    expect(await decide(user.iam, id, "MANAGER", true, "No manager")).toMatchObject({
      outcome: "next",
    });
    expect(await decide(user.owner, id, "OWNER")).toMatchObject({ error: "own_request" });
    expect(await see(user.owner, id)).toMatchObject({
      waitingFor: ["backup"],
      can: { decide: false },
    });
    // An administrator cannot either.
    const own = await asked("iam", (await makeApp()).id);
    expect(await decide(user.iam, own, "MANAGER", true, "me")).toMatchObject({
      error: "own_request",
    });
    expect((await requestsToDecide(tenantId, user.iam)).map((r) => r.id)).not.toContain(own);
  });

  it("lets administrators step in, with a comment, and marks it", async () => {
    const id = await asked("worker", (await makeApp()).id);
    expect((await requestsToDecide(tenantId, user.iam)).find((r) => r.id === id)?.forMe).toBe(
      false,
    );
    expect(await decide(user.iam, id, "MANAGER")).toMatchObject({ error: "comment_required" });
    expect(await decide(user.iam, id, "MANAGER", true, "Boss is away")).toMatchObject({
      outcome: "next",
    });
    expect((await see(user.iam, id))?.steps[0]).toMatchObject({
      by: "iam",
      byAdministrator: true,
      comment: "Boss is away",
    });
  });

  it("follows a change of manager, and falls back when nobody can decide", async () => {
    const id = await asked("worker", (await makeApp()).id);
    const move = (managerId: string | null) =>
      updateEmployee(tenantId, employee.worker, { ...input.worker, managerId }, as(adminId));
    await move(employee.backup);
    expect(await decide(user.boss, id, "MANAGER")).toMatchObject({ error: "not_found" });
    expect((await see(user.backup, id))?.can.decide).toBe(true);
    // A manager without a role that approves cannot decide.
    await move(employee.peer);
    expect(await decide(user.peer, id, "MANAGER")).toMatchObject({ error: "not_found" });
    const waiting = await requestsToDecide(tenantId, user.iam);
    expect(waiting.find((r) => r.id === id)?.forMe).toBe(true);
    await move(employee.boss);
  });

  it("keeps a waiting step when its kind of approval is switched off", async () => {
    const id = await asked("worker", (await makeApp()).id);
    const keys = ALL_SWITCHES.filter((k) => k !== "access_requests.manager_approval");
    await setTenantFeatures({ tenantId, keys }, as(platformId));
    expect(await decide(user.boss, id, "MANAGER")).toMatchObject({ error: "not_found" });
    expect((await requestsToDecide(tenantId, user.iam)).find((r) => r.id === id)?.forMe).toBe(true);
    // New requests do not ask the manager.
    const next = await asked("peer", (await makeApp()).id);
    expect((await see(user.peer, next))?.steps.map((s) => s.kind)).toEqual(["OWNER"]);

    await setTenantFeatures({ tenantId, keys: ["employees", "applications"] }, as(platformId));
    expect(await decide(user.iam, id, "MANAGER", true, "ok")).toMatchObject({
      error: "feature_off",
    });
  });
});

describe("giving and removing access (US-213)", () => {
  it("records giving and removing separately from the approval", async () => {
    const pending = await asked("worker", (await makeApp()).id);
    expect(
      await recordProvided(tenantId, { requestId: pending, note: null }, as(user.iam)),
    ).toMatchObject({ error: "invalid_state" });

    const { id, app } = await approved();
    const list = await accessList(tenantId, { view: "give", q: app.input.name });
    expect(list.requests.map((r) => r.id)).toEqual([id]);
    expect(
      await recordProvided(tenantId, { requestId: id, note: "Check your mail" }, as(user.iam)),
    ).toEqual({ ok: true });
    expect(await ask("worker", app.id)).toMatchObject({ error: "already_open" });
    expect(
      await cancelRequest(tenantId, { requestId: id, reason: null }, as(user.worker)),
    ).toMatchObject({ error: "invalid_state" });

    expect(
      await recordRemoved(tenantId, { requestId: id, reason: null }, as(user.iam)),
    ).toMatchObject({ error: "comment_required" });
    await recordRemoved(tenantId, { requestId: id, reason: "Project ended" }, as(user.iam));
    expect(await see(user.worker, id)).toMatchObject({
      status: "APPROVED",
      provisioning: "REMOVED",
      provided: { by: "iam", note: "Check your mail" },
      removed: { by: "iam", note: "Project ended" },
    });
    expect((await ask("worker", app.id)).ok).toBe(true);
  });

  it("can be cancelled by the employee, or by an administrator with a reason", async () => {
    const mine = await approved();
    expect(
      await cancelRequest(tenantId, { requestId: mine.id, reason: null }, as(user.worker)),
    ).toEqual({ ok: true });
    expect(
      await recordProvided(tenantId, { requestId: mine.id, note: null }, as(user.iam)),
    ).toMatchObject({ error: "invalid_state" });
    const theirs = await approved();
    const cancel = (reason: string | null) =>
      cancelRequest(tenantId, { requestId: theirs.id, reason }, as(user.iam));
    expect(await cancel(null)).toMatchObject({ error: "comment_required" });
    expect(await cancel("No licences left")).toEqual({ ok: true });
    expect((await see(user.worker, theirs.id))?.closedReason).toBe("No licences left");
  });

  it("closes requests and lists access to remove when someone leaves", async () => {
    const given = await approved("peer");
    await recordProvided(tenantId, { requestId: given.id, note: null }, as(user.iam));
    const open = await asked("peer", (await makeApp()).id);
    const leave = { ...input.peer, managerId: employee.boss, ...LEFT };
    expect(await updateEmployee(tenantId, employee.peer, leave, as(adminId))).toMatchObject({
      ok: true,
    });
    expect(await see(user.iam, open, true)).toMatchObject({
      status: "CANCELLED",
      closedReason: "The employee left.",
    });
    const remove = await accessList(tenantId, { view: "remove" });
    expect(remove.requests.map((r) => r.id)).toEqual([given.id]);
    expect(remove.counts.remove).toBe(1);
    expect(
      await db.notification.count({
        where: { recipientUserId: user.iam, type: "access_request.to_remove" },
      }),
    ).toBe(1);
    expect(await ask("peer", given.app.id)).toMatchObject({ error: "not_linked" });
  });
});
