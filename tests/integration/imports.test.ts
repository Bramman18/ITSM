/** Importing employees and existing access from CSV files (US-217, US-218). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { importAccess } from "@/modules/access-requests/import";
import { accessList, getRequest } from "@/modules/access-requests/queries";
import { startReview } from "@/modules/access-reviews/service";
import { importEmployees, type EmployeeImport } from "@/modules/employees/import";
import { ALL_SWITCHES, effectiveSwitches } from "@/modules/platform/features/catalogue";
import { createTenant, setTenantFeatures } from "@/modules/platform/tenants/service";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

let tenantId: string;
let otherTenantId: string;
let organisationId: string;
let platform: { actorUserId: string; ipAddress: null };
let admin: { actorUserId: string; ipAddress: null };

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

const HEAD = "Employee ID,First name,Last name,Start date";
const load = (text: string, save = true, over: Partial<EmployeeImport> = {}) =>
  importEmployees(tenantId, { text, dateFormat: "iso", createMissing: false, ...over }, admin, {
    save,
  });
const loadAccess = (text: string, save = true) =>
  importAccess(tenantId, { text, dateFormat: "iso" }, admin, { save });
const problems = (r: { problems: { row: number | null; column: string | null }[] }) =>
  r.problems.map((p) => [p.row, p.column]);
const people = () =>
  db.employee.findMany({
    where: { tenantId },
    include: { manager: true, department: true, location: true },
    orderBy: { employeeNumber: "asc" },
  });

beforeAll(async () => {
  const p = await db.user.create({
    data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  platform = { actorUserId: p.id, ipAddress: null };
  tenantId = await makeTenant("imp");
  otherTenantId = await makeTenant("imp-other");
  organisationId = (await db.organisation.findFirstOrThrow({ where: { tenantId } })).id;
  const a = await db.user.findUniqueOrThrow({ where: { email: email("imp-admin") } });
  admin = { actorUserId: a.id, ipAddress: null };
}, 60_000);

/** Every test starts with an empty organisation that has everything switched on. */
beforeEach(async () => {
  await db.accessReview.deleteMany({ where: { tenantId } });
  await db.accessRequest.deleteMany({ where: { tenantId } });
  await db.application.deleteMany({ where: { tenantId } });
  await db.employee.deleteMany({ where: { tenantId } });
  await db.department.deleteMany({ where: { tenantId } });
  await db.location.deleteMany({ where: { tenantId } });
  await purgeAuditEvents({ tenantId });
  await setTenantFeatures({ tenantId, keys: [...ALL_SWITCHES] }, platform);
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

describe("importing employees (US-217)", () => {
  const FULL = [
    `${HEAD},Email,Job title,Employment type,Status,Exit date,Department,Location,Manager`,
    // The manager comes later in the file.
    "E2,Omar,Haddad,2023-09-18,OMAR@x.test,Engineer,part time,on leave,,it,Pune,e1",
    'E1,Nina,"Patel, Dr",2021-03-01,,,,,,IT,,',
    "E3,Ana,Silva,2019-01-01,,,Contractor,Left,2024-06-30,,,E1",
  ].join("\r\n");

  it("checks without saving, then saves every row with its manager and audit events", async () => {
    await db.department.create({ data: { tenantId, organisationId, name: "IT" } });
    const unknown = await load(FULL);
    expect(problems(unknown)).toEqual([[2, "Location"]]);
    expect(unknown.saved).toBe(false);

    const check = await load(FULL, false, { createMissing: true });
    expect(check).toMatchObject({ saved: false, add: 3, skipped: 0, problems: [] });
    expect(check.notes).toEqual(["New locations: Pune."]);
    expect(await people()).toEqual([]);
    expect(await db.location.count({ where: { tenantId } })).toBe(0);

    expect(await load(FULL, true, { createMissing: true })).toMatchObject({ saved: true, add: 3 });
    expect(
      (await people()).map((e) => [
        e.employeeNumber,
        e.lastName,
        e.workEmail,
        e.employmentType,
        e.status,
        e.department?.name ?? null,
        e.location?.name ?? null,
        e.manager?.employeeNumber ?? null,
      ]),
    ).toEqual([
      ["E1", "Patel, Dr", null, "FULL_TIME", "ACTIVE", "IT", null, null],
      ["E2", "Haddad", "omar@x.test", "PART_TIME", "ON_LEAVE", "IT", "Pune", "E1"],
      ["E3", "Silva", null, "CONTRACTOR", "EXITED", null, null, "E1"],
    ]);
    const events = await db.auditEvent.groupBy({
      by: ["action"],
      where: { tenantId, actorUserId: admin.actorUserId },
      _count: true,
      orderBy: { action: "asc" },
    });
    expect(events.map((e) => [e.action, e._count])).toEqual([
      ["employee.created", 3],
      ["location.created", 1],
    ]);
  });

  it("skips and never changes existing employees, so importing twice is harmless", async () => {
    await load(`${HEAD}\nE1,Nina,Patel,2021-03-01`);
    const again = await load(
      `${HEAD},Manager\ne1,Changed,Name,2000-01-01,\nE2,Omar,H,2023-01-01,E1`,
    );
    expect(again).toMatchObject({ saved: true, add: 1, skipped: 1 });
    expect((await people()).map((e) => [e.firstName, e.manager?.firstName])).toEqual([
      ["Nina", undefined],
      ["Omar", "Nina"],
    ]);
    expect(await load(`${HEAD}\nE1,Nina,Patel,2021-03-01`)).toMatchObject({ saved: false, add: 0 });
  });

  it("reports every problem with its row and column, and saves nothing", async () => {
    await load(`${HEAD},Email\nE0,Old,One,2020-01-01,taken@x.test`);
    const r = await load(
      [
        `${HEAD},Email,Status,Exit date,Employment type,Manager`,
        "E1,,Patel,2021-03-01,,,,,",
        "E2,A,B,01/02/2021,,,,,",
        "E3,A,B,2021-01-01,TAKEN@x.test,,,,",
        "E4,A,B,2021-01-01,not-an-email,,,,",
        "E5,A,B,2021-01-01,,Left,,,",
        "E6,A,B,2021-01-01,,Active,2022-01-01,,",
        "E7,A,B,2021-01-01,,Gone,,Boss,",
        "E8,A,B,2021-01-01,,,,,E99",
        "E8,A,B,2021-01-01,,,,,",
        "E9,A,B,2021-01-01,,,,,E9",
        "bad id,A,B,2021-01-01,,,,,",
        // The manager's own row has the problem; it is reported only there.
        "E10,A,B,2021-01-01,,,,,E1",
      ].join("\n"),
    );
    expect(problems(r)).toEqual([
      [2, "First name"],
      [3, "Start date"],
      [4, "Work email"],
      [5, "Work email"],
      [6, "Exit date"],
      [7, "Exit date"],
      [8, "Employment type"],
      [8, "Status"],
      [9, "Manager employee ID"],
      [10, "Employee ID"],
      [11, "Manager employee ID"],
      [12, "Employee ID"],
    ]);
    expect((await people()).map((e) => e.employeeNumber)).toEqual(["E0"]);
  });

  it("refuses reporting loops and managers who have left", async () => {
    const r = await load(
      [
        `${HEAD},Status,Exit date,Manager`,
        "A,A,A,2021-01-01,,,B",
        "B,B,B,2021-01-01,,,C",
        "C,C,C,2021-01-01,,,B",
        "D,D,D,2021-01-01,Left,2022-01-01,",
        "E,E,E,2021-01-01,,,D",
      ].join("\n"),
    );
    // A reports into the loop but is not part of it.
    expect(problems(r)).toEqual([
      [3, "Manager employee ID"],
      [4, "Manager employee ID"],
      [6, "Manager employee ID"],
    ]);
  });

  it("handles the largest file, managers included", async () => {
    const rows = Array.from({ length: 2000 }, (_, i) => {
      const n = 2000 - i;
      return `N${n},First${n},Last${n},2020-01-01,${n > 1 ? `N${Math.floor(n / 2)}` : ""}`;
    });
    const r = await load([`${HEAD},Manager`, ...rows].join("\n"));
    expect(r).toMatchObject({ saved: true, add: 2000 });
    expect(await db.employee.count({ where: { tenantId, managerId: { not: null } } })).toBe(1999);
    expect(await db.auditEvent.count({ where: { tenantId, action: "employee.created" } })).toBe(
      2000,
    );
  }, 60_000);

  it("follows the feature switches and stays inside the organisation", async () => {
    const without = (off: string) =>
      setTenantFeatures(
        { tenantId, keys: [...effectiveSwitches(ALL_SWITCHES.filter((k) => k !== off))] },
        platform,
      );
    await without("employees.reporting_lines");
    const r = await load(`${HEAD},Manager\nE1,A,B,2021-01-01,E99`);
    expect(r).toMatchObject({ saved: true, add: 1 });
    expect(r.notes.join()).toContain("Managers are not used");
    await without("employees.import");
    expect((await load(`${HEAD}\nE2,A,B,2021-01-01`)).problems[0].message).toContain(
      "not available",
    );
    // Another organisation's employee is not a possible manager.
    await setTenantFeatures({ tenantId: otherTenantId, keys: [...ALL_SWITCHES] }, platform);
    const other = await importEmployees(
      otherTenantId,
      { text: `${HEAD},Manager\nX1,A,B,2021-01-01,E1`, dateFormat: "iso", createMissing: false },
      admin,
      { save: true },
    );
    expect(problems(other)).toEqual([[2, "Manager employee ID"]]);
  });
});

describe("recording existing access (US-218)", () => {
  const ACCESS = "Employee ID,Application,Since,Note";
  const app = (name: string, status: "ACTIVE" | "RETIRED" = "ACTIVE") =>
    db.application.create({ data: { tenantId, organisationId, name, status } });

  beforeEach(async () => {
    await load(
      `${HEAD},Status,Exit date\nE1,Nina,Patel,2021-03-01,,\nE2,Omar,Haddad,2021-03-01,,\nE3,Ana,Silva,2019-01-01,Left,2024-06-30`,
    );
    await app("Payroll");
  });

  it("records it as existing access that can be reviewed, not as approved", async () => {
    const file = `${ACCESS}\ne1,PAYROLL,2022-05-01,Runs payroll\nE2,Payroll,,`;
    expect(await loadAccess(file, false)).toMatchObject({ saved: false, add: 2 });
    expect(await db.accessRequest.count({ where: { tenantId } })).toBe(0);
    expect(await loadAccess(file)).toMatchObject({ saved: true, add: 2, problems: [] });

    const { requests } = await accessList(tenantId, { view: "current", q: "nina" });
    expect(requests).toMatchObject([{ preexisting: true, reason: "Runs payroll" }]);
    const one = await getRequest(tenantId, {
      id: requests[0].id,
      userId: admin.actorUserId,
      canProvide: true,
    });
    expect(one).toMatchObject({
      steps: [],
      provided: null,
      recordedBy: "imp Admin",
      since: new Date("2022-05-01"),
      can: { remove: true, cancel: false, decide: false },
    });
    expect(
      await db.notification.count({ where: { tenantId, type: { startsWith: "access_" } } }),
    ).toBe(0);
    expect(
      await db.auditEvent.count({ where: { tenantId, action: "access_request.recorded" } }),
    ).toBe(2);
    expect(
      await startReview(
        tenantId,
        {
          name: "First",
          reviewer: "ADMIN",
          applicationId: null,
          dueDate: "2099-01-01",
          repeatMonths: null,
        },
        admin,
      ),
    ).toMatchObject({ ok: true, count: 2 });
    // Importing the same file again changes nothing.
    expect(await loadAccess(file)).toMatchObject({ saved: false, add: 0, skipped: 2 });
  });

  it("puts access of people who left, or to retired applications, under “To remove”", async () => {
    await app("Old CRM", "RETIRED");
    const r = await loadAccess(`${ACCESS}\nE3,Payroll,,\nE1,Old CRM,,\nE1,Payroll,,`);
    expect(r.notes.join()).toContain("2 will appear under “To remove”");
    expect((await accessList(tenantId, { view: "remove" })).total).toBe(2);
  });

  it("reports problems and saves nothing", async () => {
    const r = await loadAccess(
      [
        ACCESS,
        "E9,Payroll,,",
        "E1,Unknown,,",
        "E1,Payroll,2999-01-01,",
        "E1,Payroll,,",
        "E2,Payroll,soon,",
        ",,,x",
      ].join("\n"),
    );
    expect(problems(r)).toEqual([
      [2, "Employee ID"],
      [3, "Application"],
      [4, "Since"],
      [5, "Application"],
      [6, "Since"],
      [7, "Employee ID"],
      [7, "Application"],
    ]);
    expect(await db.accessRequest.count({ where: { tenantId } })).toBe(0);
  });

  it("marks an administrator's own access in the audit log", async () => {
    const membership = await db.membership.findFirstOrThrow({
      where: { tenantId, userId: admin.actorUserId },
    });
    await db.employee.updateMany({
      where: { tenantId, employeeNumber: "E1" },
      data: { membershipId: membership.id },
    });
    await loadAccess(`${ACCESS}\nE1,Payroll,,\nE2,Payroll,,`);
    const events = await db.auditEvent.findMany({
      where: { tenantId, action: "access_request.recorded" },
    });
    const own = events.map((e) => e.metadata as Record<string, unknown>).filter((m) => m.ownAccess);
    expect(own.map((m) => m.employee)).toEqual(["Nina Patel"]);
  });
});
