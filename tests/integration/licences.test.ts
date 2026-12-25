/** Software licences: recording, who uses them, comparing with access (US-307 to US-309). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { LICENCE_FIELDS, type LicenceInput } from "@/modules/licences/fields";
import { employeeLicences, getLicence, listLicences } from "@/modules/licences/queries";
import { createLicence, giveLicence, takeLicence, updateLicence } from "@/modules/licences/service";
import { getChecklist } from "@/modules/checklists/queries";
import { startChecklist } from "@/modules/checklists/service";
import { addDays, toDay } from "@/modules/platform/dates";
import { ALL_SWITCHES } from "@/modules/platform/features/catalogue";
import { createTenant, setTenantFeatures } from "@/modules/platform/tenants/service";
import { withTenant } from "@/server/db";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const NOW = new Date();
const day = (days: number) => toDay(addDays(NOW, days));

let tenantId: string;
let otherTenantId: string;
let platform: { actorUserId: string; ipAddress: null };
let admin: { actorUserId: string; ipAddress: null };
const app = {} as Record<"office" | "design" | "foreign", string>;
const person = {} as Record<"ann" | "ben" | "gone" | "foreign", string>;

async function makeTenant(name: string) {
  const r = await createTenant(
    {
      name: `${name} ${RUN}`,
      slug: `${name}-${RUN}`,
      organisationName: `${name} ${RUN}`,
      adminName: `${name} Admin`,
      adminEmail: email(`${name}-admin`),
    },
    platform,
  );
  if (!r.ok) throw new Error("tenant not created");
  return r.tenantId;
}

const input = (over: Partial<LicenceInput> = {}): LicenceInput => ({
  ...(Object.fromEntries(LICENCE_FIELDS.map((k) => [k, null])) as unknown as LicenceInput),
  applicationId: app.office,
  name: "Business",
  type: "SUBSCRIPTION",
  ...over,
});
async function make(over: Partial<LicenceInput> = {}) {
  const r = await createLicence(tenantId, input(over), admin);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}
const give = (licenceId: string, employeeId: string) =>
  giveLicence(tenantId, { licenceId, to: { employeeId } }, admin);
const giveAll = (licenceId: string) =>
  giveLicence(tenantId, { licenceId, to: "everybody_with_access" }, admin);
const access = (employeeId: string, applicationId: string) =>
  db.accessRequest.create({
    data: {
      tenantId,
      employeeId,
      applicationId,
      reason: "test",
      status: "APPROVED",
      provisioning: "PROVIDED",
      providedAt: NOW,
    },
  });
const names = async (filters = {}) => (await listLicences(tenantId, filters)).map((l) => l.name);
async function without(...off: string[]) {
  const r = await setTenantFeatures(
    { tenantId, keys: ALL_SWITCHES.filter((k) => !off.includes(k)) },
    platform,
  );
  if (!r.ok) throw new Error("switches not saved");
}

beforeAll(async () => {
  const p = await db.user.create({
    data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  platform = { actorUserId: p.id, ipAddress: null };
  tenantId = await makeTenant("lic");
  otherTenantId = await makeTenant("lic-other");
  const a = await db.user.findUniqueOrThrow({ where: { email: email("lic-admin") } });
  admin = { actorUserId: a.id, ipAddress: null };
  // As after accepting the invitation: only active administrators see every checklist.
  await db.user.update({ where: { id: a.id }, data: { status: "ACTIVE" } });
  await db.membership.updateMany({ where: { userId: a.id }, data: { status: "ACTIVE" } });
  for (const [key, tenant] of [
    ["office", tenantId],
    ["design", tenantId],
    ["foreign", otherTenantId],
  ] as const) {
    const org = await db.organisation.findFirstOrThrow({ where: { tenantId: tenant } });
    app[key] = (
      await db.application.create({ data: { tenantId: tenant, organisationId: org.id, name: key } })
    ).id;
  }
  for (const [key, tenant] of [
    ["ann", tenantId],
    ["ben", tenantId],
    ["gone", tenantId],
    ["foreign", otherTenantId],
  ] as const) {
    const org = await db.organisation.findFirstOrThrow({ where: { tenantId: tenant } });
    person[key] = (
      await db.employee.create({
        data: {
          tenantId: tenant,
          organisationId: org.id,
          employeeNumber: key,
          firstName: key,
          lastName: "Test",
          startDate: new Date("2020-01-01"),
          ...(key === "gone" ? { status: "EXITED", exitDate: new Date("2025-01-01") } : {}),
        },
      })
    ).id;
  }
}, 60_000);

beforeEach(async () => {
  await db.licence.deleteMany({ where: { tenantId } });
  await db.accessRequest.deleteMany({ where: { tenantId } });
  await without();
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

describe("recording licences (US-307)", () => {
  it("adds, changes and shows a licence with its history", async () => {
    const id = await make({ seats: 5, cost: "100", currency: "EUR", endDate: day(30) });
    expect(await updateLicence(tenantId, id, input({ seats: 5 }), admin)).toMatchObject({
      changed: true,
    });
    const same = await updateLicence(tenantId, id, input({ seats: 5 }), admin);
    expect(same).toEqual({ ok: true, changed: false });
    const l = await getLicence(tenantId, id);
    expect(l).toMatchObject({ application: "office", ended: false, people: [] });
    expect(l?.history.map((h) => h.action)).toEqual(["licence.updated", "licence.created"]);
    expect(l?.history[0].metadata).toMatchObject({
      before: { cost: "100.00" },
      after: { cost: null },
    });
  });

  it("allows a name once per application, and only the organisation's own applications", async () => {
    const id = await make();
    const taken = { ok: false, error: "name_taken" };
    expect(await createLicence(tenantId, input({ name: "BUSINESS" }), admin)).toEqual(taken);
    await make({ applicationId: app.design });
    const move = input({ applicationId: app.design });
    expect(await updateLicence(tenantId, id, move, admin)).toEqual(taken);
    expect(await createLicence(tenantId, input({ applicationId: app.foreign }), admin)).toEqual({
      ok: false,
      error: "application_not_found",
    });
  });

  it("finds licences that end soon, have ended, or are used too much", async () => {
    await make({ name: "today", endDate: day(0) });
    await make({ name: "later", endDate: day(200), applicationId: app.design });
    await make({ name: "old", endDate: day(-1) });
    const full = await make({ name: "full", seats: 1 });
    await give(full, person.ann);
    expect(await names({ view: "over" })).toEqual([]);
    expect(await give(full, person.ben)).toMatchObject({ ok: true });
    expect(await names()).toEqual(["later", "full", "today"]);
    expect(await names({ view: "ending" })).toEqual(["today"]);
    expect(await names({ view: "ended" })).toEqual(["old"]);
    expect(await names({ view: "over" })).toEqual(["full"]);
    expect(await names({ q: "OFF tod" })).toEqual(["today"]);
    expect(await names({ applicationId: app.design })).toEqual(["later"]);
  });
});

describe("who uses a licence (US-308)", () => {
  it("gives and takes back, once per person, and keeps the history", async () => {
    const id = await make({ seats: 2 });
    expect(await give(id, person.ann)).toEqual({ ok: true, added: 1 });
    expect(await give(id, person.ann)).toEqual({ ok: false, error: "already_has_it" });
    expect(await give(id, person.gone)).toEqual({ ok: false, error: "employee_left" });
    expect(await give(id, person.foreign)).toEqual({ ok: false, error: "employee_not_found" });
    expect((await employeeLicences(tenantId, person.ann)).map((l) => l.name)).toEqual([
      "office: Business",
    ]);
    const held = (await getLicence(tenantId, id))!.people![0];
    const take = () => takeLicence(tenantId, { licenceId: id, assignmentId: held.id }, admin);
    expect(await take()).toEqual({ ok: true });
    expect(await take()).toEqual({ ok: false, error: "not_found" });
    expect(await give(id, person.ann)).toMatchObject({ ok: true });
    expect(await db.licenceAssignment.count({ where: { licenceId: id } })).toBe(2);
    expect((await getLicence(tenantId, id))?.history[1].metadata).toMatchObject({
      before: { people: 1 },
      after: { people: 0 },
      note: "Taken from ann Test.",
      employeeIds: [person.ann],
    });
  });

  it("does not give an ended licence, and gives one seat once at the same moment", async () => {
    const ended = await make({ name: "old", endDate: day(-1) });
    expect(await give(ended, person.ann)).toEqual({ ok: false, error: "ended" });
    const id = await make();
    const both = await Promise.all([give(id, person.ann), give(id, person.ann)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });

  it("shows licences of people who left, also on their leaving checklist", async () => {
    const id = await make();
    await give(id, person.ben);
    const started = await startChecklist(
      tenantId,
      { employeeId: person.ben, kind: "LEAVE", date: day(0) },
      admin,
    );
    expect(started).toMatchObject({ ok: true });
    const checklist = await db.checklist.findFirstOrThrow({ where: { tenantId } });
    const c = await getChecklist(tenantId, { id: checklist.id, userId: admin.actorUserId });
    expect(c?.stillOpen.licences).toEqual(["office: Business"]);
    expect(await names({ view: "leavers" })).toEqual([]);
    await db.employee.update({
      where: { id: person.ben },
      data: { status: "EXITED", exitDate: NOW },
    });
    expect(await names({ view: "leavers" })).toEqual(["Business"]);
    await db.employee.update({
      where: { id: person.ben },
      data: { status: "ACTIVE", exitDate: null },
    });
  });
});

describe("comparing with access (US-309)", () => {
  it("lists people with access but no valid licence, and gives it to all of them", async () => {
    for (const e of [person.ann, person.ben, person.gone]) await access(e, app.office);
    await access(person.ann, app.design);
    const old = await make({ name: "old" });
    await give(old, person.ann);
    const id = await make();
    const missing = async () => (await getLicence(tenantId, id))?.missing.map((m) => m.name);
    expect(await missing()).toEqual(["ben Test"]);
    // An ended licence does not count.
    await updateLicence(tenantId, old, input({ name: "old", endDate: day(-1) }), admin);
    expect(await missing()).toEqual(["ann Test", "ben Test"]);
    expect(await giveAll(id)).toEqual({ ok: true, added: 2 });
    expect(await missing()).toEqual([]);
    expect(await giveAll(id)).toEqual({ ok: false, error: "nobody_to_add" });
  });
});

describe("switches and separation", () => {
  it("keeps but hides what is switched off", async () => {
    const id = await make({ cost: "5", currency: "USD", supplier: "Shop" });
    await give(id, person.ann);
    await without("assets.purchases", "assets.licence_people");
    const l = await getLicence(tenantId, id);
    expect(l).toMatchObject({ people: null, missing: [], values: { cost: null, supplier: null } });
    expect(l?.history).toHaveLength(1);
    expect((await listLicences(tenantId))[0].used).toBeNull();
    expect(await employeeLicences(tenantId, person.ann)).toEqual([]);
    expect(await give(id, person.ben)).toEqual({ ok: false, error: "feature_off" });
    expect(await updateLicence(tenantId, id, input({ notes: "x" }), admin)).toMatchObject({
      changed: true,
    });
    expect((await db.licence.findUniqueOrThrow({ where: { id } })).supplier).toBe("Shop");
    await without("assets.licences", "assets.licence_people");
    expect(await createLicence(tenantId, input({ name: "n" }), admin)).toEqual({
      ok: false,
      error: "feature_off",
    });
  });

  it("is invisible to other organisations, in the database too", async () => {
    const id = await make();
    await give(id, person.ann);
    expect(await getLicence(otherTenantId, id)).toBeNull();
    expect(await updateLicence(otherTenantId, id, input(), admin)).toEqual({
      ok: false,
      error: "not_found",
    });
    const seen = await withTenant(otherTenantId, async (tx) => [
      await tx.licence.count(),
      await tx.licenceAssignment.count(),
    ]);
    expect(seen).toEqual([0, 0]);
  });
});
