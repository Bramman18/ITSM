/**
 * Employee records (US-201 to US-205).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createEmployee,
  getEmployee,
  listEmployees,
  updateEmployee,
  type EmployeeInput,
} from "@/modules/employees/service";
import {
  createDepartment,
  createLocation,
  deleteDepartment,
  deleteLocation,
} from "@/modules/platform/organisation/service";
import { createTenant } from "@/modules/platform/tenants/service";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

let tenantId: string;
let otherTenantId: string;
let actor: { actorUserId: string; ipAddress: string | null };
let deptId: string;
let otherDeptId: string;
let locationId: string;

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

const base = (over: Partial<EmployeeInput> = {}): EmployeeInput => ({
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

async function add(over: Partial<EmployeeInput> = {}, tenant = tenantId) {
  const r = await createEmployee(tenant, base(over), actor);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

/** The stored values, ready to pass back to updateEmployee with changes. */
async function current(id: string): Promise<EmployeeInput> {
  const e = await getEmployee(tenantId, id);
  if (!e) throw new Error("missing");
  return {
    employeeNumber: e.employeeNumber,
    firstName: e.firstName,
    lastName: e.lastName,
    workEmail: e.workEmail,
    jobTitle: e.jobTitle,
    employmentType: e.employmentType,
    status: e.status,
    startDate: e.startDate,
    exitDate: e.exitDate,
    departmentId: e.departmentId,
    locationId: e.locationId,
    managerId: e.managerId,
  };
}

beforeAll(async () => {
  const platformId = (
    await db.user.create({
      data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
    })
  ).id;
  tenantId = await makeTenant("emp", platformId);
  otherTenantId = await makeTenant("emp-other", platformId);
  const adminId = (await db.user.findUniqueOrThrow({ where: { email: email("emp-admin") } })).id;
  actor = { actorUserId: adminId, ipAddress: null };

  const dept = await createDepartment(
    tenantId,
    { name: "Engineering", code: null, costCentre: null, parentId: null },
    actor,
  );
  const otherDept = await createDepartment(
    otherTenantId,
    { name: "Elsewhere", code: null, costCentre: null, parentId: null },
    actor,
  );
  const loc = await createLocation(
    tenantId,
    {
      name: "Chennai",
      addressLine1: null,
      addressLine2: null,
      city: null,
      region: null,
      postalCode: null,
      country: "IN",
    },
    actor,
  );
  if (!dept.ok || !otherDept.ok || !loc.ok) throw new Error("set-up failed");
  deptId = dept.id;
  otherDeptId = otherDept.id;
  locationId = loc.id;
});

afterAll(async () => {
  const tenants = await db.tenant.findMany({ where: { slug: { endsWith: `-${RUN}` } } });
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  const tenantIds = tenants.map((t) => t.id);
  await purgeAuditEvents({
    OR: [{ tenantId: { in: tenantIds } }, { actorUserId: { in: users.map((u) => u.id) } }],
  });
  // Reporting lines are NO ACTION references: clear them before the tenant cascade.
  await db.employee.updateMany({
    where: { tenantId: { in: tenantIds } },
    data: { managerId: null },
  });
  await db.employee.deleteMany({ where: { tenantId: { in: tenantIds } } });
  await db.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  await disconnect();
});

describe("employee records (US-201)", () => {
  it("adds an employee with every field and audits it", async () => {
    const id = await add({
      employeeNumber: "EMP-0001",
      firstName: "Nina",
      lastName: "Patel",
      workEmail: "Nina.Patel@Example.com",
      jobTitle: "Engineer",
      employmentType: "CONTRACTOR",
      departmentId: deptId,
      locationId,
    });
    const e = await getEmployee(tenantId, id);
    expect(e).toMatchObject({
      name: "Nina Patel",
      workEmail: "nina.patel@example.com",
      startDate: "2024-01-15",
      exitDate: null,
      department: { name: "Engineering" },
      location: { name: "Chennai" },
    });
    expect(e?.history.map((h) => h.action)).toEqual(["employee.created"]);
  });

  it("keeps employee IDs and work emails unique in the organisation", async () => {
    expect(await createEmployee(tenantId, base({ employeeNumber: "emp-0001" }), actor)).toEqual({
      ok: false,
      error: "number_taken",
    });
    expect(
      await createEmployee(tenantId, base({ workEmail: "NINA.patel@example.com" }), actor),
    ).toEqual({ ok: false, error: "email_taken" });
    // Another organisation may use the same values.
    await expect(
      add({ employeeNumber: "EMP-0001", workEmail: "nina.patel@example.com" }, otherTenantId),
    ).resolves.toBeTypeOf("string");
  });

  it("refuses departments, locations and managers from another organisation", async () => {
    const outsider = (await listEmployees(otherTenantId)).employees[0].id;
    for (const [field, value, error] of [
      ["departmentId", otherDeptId, "department_not_found"],
      ["locationId", randomUUID(), "location_not_found"],
      ["managerId", outsider, "manager_not_found"],
    ] as const) {
      expect(await createEmployee(tenantId, base({ [field]: value }), actor)).toMatchObject({
        ok: false,
        error,
      });
    }
  });

  it("records only the fields that changed, and ignores unknown ones", async () => {
    const id = await add({ firstName: "Omar" });
    const input = { ...(await current(id)), jobTitle: "Analyst", isAdmin: true } as EmployeeInput;
    expect(await updateEmployee(tenantId, id, input, actor)).toEqual({
      ok: true,
      changed: true,
      moved: false,
    });
    expect(await updateEmployee(tenantId, id, input, actor)).toEqual({
      ok: true,
      changed: false,
      moved: false,
    });
    const [latest] = (await getEmployee(tenantId, id))!.history;
    expect(latest.metadata).toEqual({ before: { jobTitle: null }, after: { jobTitle: "Analyst" } });
  });

  it("is invisible to other organisations (Row-Level Security)", async () => {
    const id = await add();
    expect(await getEmployee(otherTenantId, id)).toBeNull();
    expect(await updateEmployee(otherTenantId, id, base(), actor)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("status and exit (US-203)", () => {
  it("requires an exit date exactly when the employee has left, not before the start", async () => {
    expect(await createEmployee(tenantId, base({ status: "EXITED" }), actor)).toMatchObject({
      error: "exit_date_required",
    });
    expect(await createEmployee(tenantId, base({ exitDate: "2025-01-01" }), actor)).toMatchObject({
      error: "exit_date_not_allowed",
    });
    expect(
      await createEmployee(tenantId, base({ status: "EXITED", exitDate: "2023-12-31" }), actor),
    ).toMatchObject({ error: "exit_before_start" });
  });

  it("backs the rules up in the database", async () => {
    const id = await add();
    await expect(
      db.employee.update({ where: { id }, data: { status: "EXITED" } }),
    ).rejects.toThrow();
    await expect(db.employee.update({ where: { id }, data: { managerId: id } })).rejects.toThrow();
  });

  it("will not let a manager leave while people still report to them", async () => {
    const boss = await add({ firstName: "Boss" });
    await add({ managerId: boss });
    await add({ managerId: boss, status: "ON_LEAVE" });
    await add({ managerId: boss, status: "EXITED", exitDate: "2024-06-30" });
    const leaving = { ...(await current(boss)), status: "EXITED" as const, exitDate: "2025-03-31" };
    expect(await updateEmployee(tenantId, boss, leaving, actor)).toEqual({
      ok: false,
      error: "has_reports",
      count: 2,
    });
  });
});

describe("reporting lines (US-204)", () => {
  it("refuses self-management, loops and managers who have left", async () => {
    const a = await add({ firstName: "A" });
    const b = await add({ firstName: "B", managerId: a });
    const c = await add({ firstName: "C", managerId: b });
    expect(
      await updateEmployee(tenantId, a, { ...(await current(a)), managerId: a }, actor),
    ).toMatchObject({ error: "self_manager" });
    expect(
      await updateEmployee(tenantId, a, { ...(await current(a)), managerId: c }, actor),
    ).toMatchObject({ error: "cycle" });

    const gone = await add({ status: "EXITED", exitDate: "2024-12-31" });
    expect(await createEmployee(tenantId, base({ managerId: gone }), actor)).toMatchObject({
      error: "manager_exited",
    });
    expect((await getEmployee(tenantId, a))?.reports.map((r) => r.id)).toEqual([b]);
  });
});

describe("finding employees (US-202)", () => {
  it("searches by words across fields, filters, and hides people who left", async () => {
    await add({ firstName: "Zara", lastName: `Quill${RUN}`, jobTitle: "Designer" });
    await add({
      firstName: "Zed",
      lastName: `Quill${RUN}`,
      status: "EXITED",
      exitDate: "2024-12-31",
    });
    const names = async (f: Parameters<typeof listEmployees>[1]) =>
      (await listEmployees(tenantId, f)).employees.map((e) => e.name).sort();

    expect(await names({ q: `quill${RUN}` })).toEqual([`Zara Quill${RUN}`]);
    expect(await names({ q: `quill${RUN}`, status: "all" })).toEqual([
      `Zara Quill${RUN}`,
      `Zed Quill${RUN}`,
    ]);
    expect(await names({ q: `zar quill${RUN}` })).toEqual([`Zara Quill${RUN}`]);
    expect(await names({ q: `designer quill${RUN}` })).toEqual([`Zara Quill${RUN}`]);
    expect(await names({ q: "EMP-0001", departmentId: deptId })).toEqual(["Nina Patel"]);
    expect(await names({ q: "EMP-0001", departmentId: otherDeptId })).toEqual([]);
  });
});

describe("department and location removal (US-205)", () => {
  it("is refused while employees are assigned, with the number", async () => {
    // Nina (EMP-0001) is in Engineering and Chennai.
    expect(await deleteDepartment(tenantId, deptId, actor)).toEqual({
      ok: false,
      error: "has_employees",
      count: 1,
    });
    expect(await deleteLocation(tenantId, locationId, actor)).toEqual({
      ok: false,
      error: "has_employees",
      count: 1,
    });
  });
});
