/**
 * Features and options per tenant (US-122, US-123).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  applicationHistory,
  createApplication,
  getApplication,
  listApplications,
  updateApplication,
  type ApplicationInput,
} from "@/modules/applications/service";
import {
  createEmployee,
  getEmployee,
  listEmployees,
  updateEmployee,
  type EmployeeInput,
} from "@/modules/employees/service";
import { getTenantAccess } from "@/modules/platform/auth/service";
import { ALL_SWITCHES, effectiveSwitches } from "@/modules/platform/features/catalogue";
import {
  createTenant,
  getTenantDetail,
  setTenantFeatures,
} from "@/modules/platform/tenants/service";
import { withTenant } from "@/server/db";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

let tenantId: string;
let otherTenantId: string;
let adminId: string;
let platform: { actorUserId: string; ipAddress: string | null };
let admin: { actorUserId: string; ipAddress: string | null };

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

const set = (...keys: string[]) => setTenantFeatures({ tenantId, keys }, platform);
/** Everything except these and what depends on them, as the features form sends it. */
const without = (...off: string[]) =>
  set(...effectiveSwitches(ALL_SWITCHES.filter((k) => !off.includes(k))));

const staff = (over: Partial<EmployeeInput> = {}): EmployeeInput => ({
  employeeNumber: `E-${randomUUID().slice(0, 6)}`,
  firstName: "Test",
  lastName: "Person",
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
});
const app = (over: Partial<ApplicationInput> = {}): ApplicationInput => ({
  name: `App ${randomUUID().slice(0, 8)}`,
  description: null,
  category: "OTHER",
  vendor: null,
  url: null,
  criticality: "MEDIUM",
  status: "ACTIVE",
  ownerId: null,
  backupOwnerId: null,
  ...over,
});
const LEFT = { status: "EXITED", exitDate: "2025-06-30" } as const;

async function addEmployee(over: Partial<EmployeeInput> = {}) {
  const input = staff(over);
  const r = await createEmployee(tenantId, input, admin);
  if (!r.ok) throw new Error(r.error);
  return { id: r.id, input };
}

beforeAll(async () => {
  const p = await db.user.create({
    data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  platform = { actorUserId: p.id, ipAddress: null };
  tenantId = await makeTenant("feat");
  otherTenantId = await makeTenant("feat-other");
  adminId = (await db.user.findUniqueOrThrow({ where: { email: email("feat-admin") } })).id;
  admin = { actorUserId: adminId, ipAddress: null };
});

beforeEach(async () => {
  await set(...ALL_SWITCHES);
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

describe("features per tenant (US-122)", () => {
  it("new tenants have everything; a change affects one tenant and is audited", async () => {
    expect((await getTenantDetail(otherTenantId))?.features).toEqual([...ALL_SWITCHES]);
    expect(await set("employees")).toEqual({ ok: true, changed: true });
    expect(await set("employees")).toEqual({ ok: true, changed: false });

    const here = await getTenantDetail(tenantId);
    expect(here?.features).toEqual(["employees"]);
    expect(here?.history[0]).toMatchObject({
      action: "platform.tenant_features_changed",
      detail:
        "off: Managers and reporting lines, Employee import, Joining and leaving checklists, Own checklist tasks, Application catalogue, Application owners, Access requests, Manager approval, Application owner approval, Access reviews, Existing access import, IT assets, Equipment per employee, Own equipment, Purchase and warranty, Equipment import, Software licences, Licences per employee",
    });
    expect((await getTenantDetail(otherTenantId))?.features).toEqual([...ALL_SWITCHES]);
  });

  it("removes the feature's permissions, even an administrator's, and gives them back", async () => {
    const permissions = async () => (await getTenantAccess(adminId, tenantId)).permissions;
    const all = await permissions();
    expect(all).toEqual(expect.arrayContaining(["employee:manage", "application:read"]));
    await set();
    const left = await permissions();
    expect(left.filter((p) => /^(employee|application):/.test(p))).toEqual([]);
    expect(left).toEqual(expect.arrayContaining(["user:manage", "audit:read"]));
    await set(...ALL_SWITCHES);
    expect(await permissions()).toEqual(all);
  });

  it("cannot be changed by the tenant itself, even in the database", async () => {
    await set("employees");
    await expect(
      withTenant(tenantId, (tx) => tx.tenantFeature.create({ data: { tenantId, key: "x" } })),
    ).rejects.toThrow();
    await expect(
      withTenant(tenantId, (tx) =>
        tx.tenantFeature.updateMany({ where: { tenantId }, data: { key: "applications" } }),
      ),
    ).rejects.toThrow();
    const deleted = await withTenant(tenantId, (tx) => tx.tenantFeature.deleteMany());
    expect(deleted.count).toBe(0);
    // It sees its own switches only.
    const seen = await withTenant(tenantId, (tx) => tx.tenantFeature.findMany());
    expect(seen.map((f) => [f.tenantId, f.key])).toEqual([[tenantId, "employees"]]);
  });

  it("refuses combinations that cannot work, and ignores what it does not know", async () => {
    expect(await set("applications", "applications.owners")).toEqual({
      ok: false,
      error: "missing_requirement",
      key: "applications.owners",
      requires: "employees",
    });
    // An option without its feature is dropped.
    expect(await set("applications", "employees.reporting_lines", "nonsense")).toMatchObject({
      ok: true,
    });
    expect((await getTenantDetail(tenantId))?.features).toEqual(["applications"]);
    expect(await setTenantFeatures({ tenantId: randomUUID(), keys: [] }, platform)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("options inside a feature (US-123)", () => {
  it("reporting lines off: managers are hidden, kept, and block nobody", async () => {
    const boss = await addEmployee({ firstName: "Boss", lastName: RUN });
    const report = await addEmployee({ managerId: boss.id });
    await without("employees.reporting_lines");

    expect(await getEmployee(tenantId, report.id)).toMatchObject({
      managerId: null,
      manager: null,
    });
    expect((await getEmployee(tenantId, boss.id))?.reports).toEqual([]);
    const listed = (await listEmployees(tenantId)).employees.find((e) => e.id === report.id);
    expect(listed?.manager).toBeNull();
    expect(JSON.stringify((await getEmployee(tenantId, report.id))?.history)).not.toContain(
      boss.id,
    );

    // The form no longer sends a manager: saving must not lose the stored one.
    const edited = { ...report.input, managerId: null, jobTitle: "Clerk" };
    expect(await updateEmployee(tenantId, report.id, edited, admin)).toMatchObject({ ok: true });
    // Nor can a crafted request set one.
    const crafted = await addEmployee({ managerId: boss.id });
    // The boss can leave: nobody can see, or fix, the hidden reports.
    expect(
      await updateEmployee(tenantId, boss.id, { ...boss.input, ...LEFT }, admin),
    ).toMatchObject({ ok: true });
    expect(
      await updateEmployee(tenantId, report.id, { ...edited, jobTitle: "Lead" }, admin),
    ).toMatchObject({ ok: true });

    await set(...ALL_SWITCHES);
    expect((await getEmployee(tenantId, report.id))?.manager?.id).toBe(boss.id);
    expect((await getEmployee(tenantId, crafted.id))?.manager).toBeNull();
  });

  it("owners off: owners are hidden, kept, and block nobody", async () => {
    const owner = await addEmployee();
    const backup = await addEmployee();
    const input = app({ ownerId: owner.id, backupOwnerId: backup.id });
    const created = await createApplication(tenantId, input, admin);
    if (!created.ok) throw new Error(created.error);
    await without("applications.owners");

    expect(await getApplication(tenantId, created.id)).toMatchObject({
      ownerId: null,
      owner: null,
      backupOwner: null,
    });
    const listed = await listApplications(tenantId, { q: input.name, noOwner: true });
    expect(listed.applications.map((a) => a.owner)).toEqual([null]);
    expect(JSON.stringify(await applicationHistory(tenantId, created.id))).not.toContain(owner.id);

    const edited = { ...input, ownerId: null, backupOwnerId: null, vendor: "Acme" };
    expect(await updateApplication(tenantId, created.id, edited, admin)).toMatchObject({
      ok: true,
    });
    expect(
      await updateEmployee(tenantId, backup.id, { ...backup.input, ...LEFT }, admin),
    ).toMatchObject({ ok: true });

    await set(...ALL_SWITCHES);
    expect(await getApplication(tenantId, created.id)).toMatchObject({
      vendor: "Acme",
      ownerId: owner.id,
      backupOwnerId: backup.id,
    });
  });
});
