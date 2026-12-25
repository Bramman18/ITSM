/**
 * Application catalogue and owners (US-206 to US-208).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  applicationHistory,
  applicationsOwnedBy,
  createApplication,
  getApplication,
  listApplications,
  updateApplication,
  type ApplicationInput,
} from "@/modules/applications/service";
import {
  createEmployee,
  employeeOptions,
  getEmployee,
  updateEmployee,
  type EmployeeInput,
} from "@/modules/employees/service";
import { createTenant } from "@/modules/platform/tenants/service";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

let tenantId: string;
let otherTenantId: string;
let actor: { actorUserId: string; ipAddress: string | null };

async function makeTenant(name: string, platformId: string) {
  const result = await createTenant(
    {
      name: `${name} ${RUN}`,
      slug: `${name}-${RUN}`,
      organisationName: `${name} ${RUN}`,
      adminName: `${name} Admin`,
      adminEmail: email(`${name}-admin`),
    },
    { actorUserId: platformId, ipAddress: null },
  );
  if (!result.ok) throw new Error("tenant not created");
  return result.tenantId;
}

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

const LEFT = { status: "EXITED", exitDate: "2025-06-30" } as const;

async function addApp(over: Partial<ApplicationInput> = {}, tenant = tenantId) {
  const r = await createApplication(tenant, app(over), actor);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}
async function addEmployee(over: Partial<EmployeeInput> = {}, tenant = tenantId) {
  const input = staff(over);
  const r = await createEmployee(tenant, input, actor);
  if (!r.ok) throw new Error(r.error);
  return { id: r.id, input };
}

beforeAll(async () => {
  const platformId = (
    await db.user.create({
      data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
    })
  ).id;
  tenantId = await makeTenant("apps", platformId);
  otherTenantId = await makeTenant("apps-other", platformId);
  const admin = await db.user.findUniqueOrThrow({ where: { email: email("apps-admin") } });
  actor = { actorUserId: admin.id, ipAddress: null };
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

describe("application catalogue (US-206)", () => {
  it("adds, edits and audits, recording only known fields that changed", async () => {
    const input = app({ name: `Qualys ${RUN}`, vendor: "Qualys", url: "https://example.com" });
    const created = await createApplication(tenantId, input, actor);
    if (!created.ok) throw new Error(created.error);
    const edited = { ...input, criticality: "HIGH", tenantId: otherTenantId } as ApplicationInput;
    expect(await updateApplication(tenantId, created.id, edited, actor)).toEqual({
      ok: true,
      changed: true,
    });
    expect(await updateApplication(tenantId, created.id, edited, actor)).toEqual({
      ok: true,
      changed: false,
    });
    expect(await getApplication(tenantId, created.id)).toMatchObject({ criticality: "HIGH" });
    const history = await applicationHistory(tenantId, created.id);
    expect(history.map((h) => h.action).sort()).toEqual([
      "application.created",
      "application.updated",
    ]);
    expect(history.find((h) => h.action === "application.updated")?.metadata).toEqual({
      before: { criticality: "MEDIUM" },
      after: { criticality: "HIGH" },
    });
  });

  it("keeps names unique per organisation, whatever the capitals", async () => {
    const name = `Unique ${RUN}`;
    const id = await addApp({ name });
    const taken = { ok: false, error: "name_taken" };
    expect(await createApplication(tenantId, app({ name: name.toUpperCase() }), actor)).toEqual(
      taken,
    );
    const second = await addApp();
    expect(await updateApplication(tenantId, second, app({ name }), actor)).toEqual(taken);
    // Changing only the capitals of its own name is fine, and other organisations are separate.
    expect(
      await updateApplication(tenantId, id, app({ name: name.toUpperCase() }), actor),
    ).toMatchObject({ ok: true });
    await expect(addApp({ name }, otherTenantId)).resolves.toBeTypeOf("string");
  });

  it("refuses addresses that are not web addresses, in the database too", async () => {
    expect(await createApplication(tenantId, app({ url: "javascript:alert(1)" }), actor)).toEqual({
      ok: false,
      error: "invalid_url",
    });
    const id = await addApp();
    await expect(
      db.application.update({ where: { id }, data: { url: "javascript:alert(1)" } }),
    ).rejects.toThrow();
  });

  it("is invisible to other organisations", async () => {
    const id = await addApp();
    expect(await getApplication(otherTenantId, id)).toBeNull();
    expect(await applicationHistory(otherTenantId, id)).toEqual([]);
    expect(await updateApplication(otherTenantId, id, app(), actor)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("finding applications (US-207)", () => {
  it("searches by words, filters, and hides retired applications", async () => {
    const tag = `Find${RUN}`;
    const owner = await addEmployee({ firstName: "Olive", lastName: "Owner" });
    await addApp({ name: `${tag} Mail`, vendor: "Acme", ownerId: owner.id });
    await addApp({ name: `${tag} Vault`, category: "SECURITY" });
    await addApp({ name: `${tag} Old`, status: "RETIRED" });
    const names = async (f: Parameters<typeof listApplications>[1]) =>
      (await listApplications(tenantId, f)).applications.map((a) => a.name.replace(`${tag} `, ""));

    expect(await names({ q: tag })).toEqual(["Mail", "Vault"]);
    expect(await names({ q: tag, status: "all" })).toEqual(["Mail", "Old", "Vault"]);
    expect(await names({ q: tag, status: "RETIRED" })).toEqual(["Old"]);
    expect(await names({ q: `acme ${tag}` })).toEqual(["Mail"]);
    expect(await names({ q: tag, category: "SECURITY" })).toEqual(["Vault"]);
    expect(await names({ q: tag, noOwner: true })).toEqual(["Vault"]);
  });
});

describe("application owners (US-208)", () => {
  it("need to be two different current employees of this organisation", async () => {
    const a = await addEmployee();
    const gone = await addEmployee(LEFT);
    const outsider = await addEmployee({}, otherTenantId);
    for (const [over, error] of [
      [{ ownerId: outsider.id }, "owner_not_found"],
      [{ ownerId: gone.id }, "owner_exited"],
      [{ ownerId: a.id, backupOwnerId: outsider.id }, "backup_not_found"],
      [{ ownerId: a.id, backupOwnerId: gone.id }, "backup_exited"],
      [{ ownerId: a.id, backupOwnerId: a.id }, "same_owner"],
      [{ backupOwnerId: a.id }, "backup_needs_owner"],
      // Someone who has left cannot be put on a retired application either.
      [{ ownerId: gone.id, status: "RETIRED" }, "owner_exited"],
    ] as const) {
      expect(await createApplication(tenantId, app(over), actor)).toEqual({ ok: false, error });
    }
    const id = await addApp();
    await expect(
      db.application.update({ where: { id }, data: { backupOwnerId: a.id } }),
    ).rejects.toThrow();
  });

  it("cannot leave until their active applications are reassigned", async () => {
    const owner = await addEmployee({ firstName: "Lea", lastName: "Ving" });
    const other = await addEmployee();
    const first = app({ ownerId: owner.id });
    const firstId = await addApp(first);
    const second = app({ ownerId: other.id, backupOwnerId: owner.id });
    const secondId = await addApp(second);
    expect((await applicationsOwnedBy(tenantId, owner.id)).map((x) => [x.id, x.backup])).toEqual(
      expect.arrayContaining([
        [firstId, false],
        [secondId, true],
      ]),
    );

    const leave = () => updateEmployee(tenantId, owner.id, { ...owner.input, ...LEFT }, actor);
    expect(await leave()).toEqual({ ok: false, error: "owns_applications", count: 2 });

    const retired = { ...first, status: "RETIRED" as const };
    await updateApplication(tenantId, firstId, retired, actor);
    await updateApplication(tenantId, secondId, { ...second, backupOwnerId: null }, actor);
    expect(await leave()).toEqual({ ok: true, changed: true, moved: false });

    // The retired application keeps the name and can still be corrected…
    expect(
      await updateApplication(tenantId, firstId, { ...retired, description: "Old" }, actor),
    ).toMatchObject({ ok: true });
    expect((await getApplication(tenantId, firstId))?.owner?.name).toBe("Lea Ving");
    // …but cannot become active again under someone who has left.
    expect(await updateApplication(tenantId, firstId, first, actor)).toEqual({
      ok: false,
      error: "owner_exited",
    });
  });
});

describe("employees whose manager has left (US-204)", () => {
  it("someone who has left keeps their manager's name when corrected", async () => {
    const boss = await addEmployee({ firstName: "Old", lastName: "Boss" });
    const report = await addEmployee({ managerId: boss.id, ...LEFT });
    await updateEmployee(tenantId, boss.id, { ...boss.input, ...LEFT }, actor);

    expect(
      await updateEmployee(tenantId, report.id, { ...report.input, jobTitle: "Clerk" }, actor),
    ).toEqual({ ok: true, changed: true, moved: false });
    expect((await getEmployee(tenantId, report.id))?.manager?.name).toBe("Old Boss");
    // Coming back needs a current manager.
    expect(
      await updateEmployee(
        tenantId,
        report.id,
        { ...report.input, status: "ACTIVE", exitDate: null },
        actor,
      ),
    ).toMatchObject({ error: "manager_exited" });

    const ids = async (keep?: string[]) =>
      (await employeeOptions(tenantId, keep)).map((o) => o.value);
    expect(await ids()).not.toContain(boss.id);
    expect(await ids([boss.id])).toContain(boss.id);
  });
});
