/** Importing existing equipment from a CSV file (US-306). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { importAssets, type AssetImport } from "@/modules/assets/import";
import { ASSET_EXAMPLE } from "@/modules/assets/import-columns";
import { getAsset, listAssets } from "@/modules/assets/queries";
import { addDays, toDay } from "@/modules/platform/dates";
import { ALL_SWITCHES } from "@/modules/platform/features/catalogue";
import { toCsv } from "@/modules/platform/import/csv";
import { createTenant, setTenantFeatures } from "@/modules/platform/tenants/service";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const NOW = new Date();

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

const load = (text: string, save = true, over: Partial<AssetImport> = {}) =>
  importAssets(tenantId, { text, dateFormat: "iso", createMissing: false, ...over }, admin, {
    save,
  });
const problems = (r: { problems: { row: number | null; column: string | null }[] }) =>
  r.problems.map((p) => [p.row, p.column]);
const stored = () =>
  db.asset.findMany({
    where: { tenantId },
    include: { department: true, location: true, assignments: { include: { employee: true } } },
    orderBy: { tag: "asc" },
  });
async function setFeatures(keys: readonly string[]) {
  const r = await setTenantFeatures({ tenantId, keys: [...keys] }, platform);
  if (!r.ok) throw new Error("switches not saved");
}

beforeAll(async () => {
  const p = await db.user.create({
    data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  platform = { actorUserId: p.id, ipAddress: null };
  tenantId = await makeTenant("aimp");
  otherTenantId = await makeTenant("aimp-other");
  organisationId = (await db.organisation.findFirstOrThrow({ where: { tenantId } })).id;
  const a = await db.user.findUniqueOrThrow({ where: { email: email("aimp-admin") } });
  admin = { actorUserId: a.id, ipAddress: null };
  const person = (employeeNumber: string, workEmail: string, left = false) => ({
    tenantId,
    organisationId,
    employeeNumber,
    firstName: employeeNumber,
    lastName: "Test",
    workEmail,
    startDate: new Date("2020-01-01"),
    ...(left ? { status: "EXITED" as const, exitDate: new Date("2025-01-01") } : {}),
  });
  await db.employee.createMany({
    data: [person("E1", "nina@x.test"), person("E2", "omar@x.test"), person("E3", "", true)].map(
      (e) => ({ ...e, workEmail: e.workEmail || null }),
    ),
  });
  const other = await db.organisation.findFirstOrThrow({ where: { tenantId: otherTenantId } });
  await db.employee.create({
    data: { ...person("X9", "x9@x.test"), tenantId: otherTenantId, organisationId: other.id },
  });
}, 60_000);

beforeEach(async () => {
  await db.asset.deleteMany({ where: { tenantId } });
  await db.department.deleteMany({ where: { tenantId } });
  await db.location.deleteMany({ where: { tenantId } });
  await db.notification.deleteMany({ where: { tenantId } });
  await purgeAuditEvents({ tenantId });
  await setFeatures(ALL_SWITCHES);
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

const FULL = [
  "Asset ID;Type;Make;Model;Serial;Status;Assigned to;Received on;Department;Location;Price;Currency;Warranty expiry;Colour",
  "LT-1;Notebook;Dell;5440;S1;;e1;05/02/2024;IT;Pune;1,25,000.5;inr;31/01/2027;grey",
  "LT-2;laptop;;;;In repair;OMAR@x.test;;;;;;;",
  "PR-1;Printer;HP;;;in use;;;;pune;;;;",
  "MO-1;Monitor;;;;;;;;;;;;",
  "OLD-1;PC;;;;Disposed;;;;;;;;",
  "LT-3;Laptop;;;;;E3;01/01/2024;;;;;;",
].join("\r\n");
const DMY = { dateFormat: "dmy", createMissing: true } as const;

describe("importing equipment (US-306)", () => {
  it("checks without saving, then saves the equipment with who has it", async () => {
    const check = await load(FULL, false, DMY);
    expect(check).toMatchObject({ saved: false, add: 6, skipped: 0, problems: [] });
    expect(check.notes).toEqual([
      "Columns not used: Colour.",
      "1 asset without “Received on” will be recorded as received today.",
      "1 asset will be recorded with somebody who has left.",
      "New departments: IT.",
      "New locations: Pune.",
    ]);
    expect(await stored()).toEqual([]);
    expect(await db.location.count({ where: { tenantId } })).toBe(0);

    expect(await load(FULL, true, DMY)).toMatchObject({ saved: true, add: 6 });
    const day = (d: Date | undefined) => d && toDay(d);
    expect(
      (await stored()).map((a) => [
        a.tag,
        a.category,
        a.status,
        a.location?.name ?? null,
        a.assignments[0]?.employee.employeeNumber ?? null,
        day(a.assignments[0]?.fromDate),
      ]),
    ).toEqual([
      ["LT-1", "LAPTOP", "IN_USE", "Pune", "E1", "2024-02-05"],
      ["LT-2", "LAPTOP", "IN_REPAIR", null, "E2", toDay(NOW)],
      ["LT-3", "LAPTOP", "IN_USE", null, "E3", "2024-01-01"],
      ["MO-1", "MONITOR", "IN_STOCK", null, null, undefined],
      ["OLD-1", "DESKTOP", "RETIRED", null, null, undefined],
      ["PR-1", "PRINTER", "IN_USE", "Pune", null, undefined],
    ]);
    const first = (await stored())[0];
    const page = await getAsset(tenantId, first.id);
    expect(page?.values).toMatchObject({
      purchaseCost: "125000.50",
      currency: "INR",
      warrantyEnd: "2027-01-31",
    });
    expect(page?.history).toHaveLength(1);
    expect(page?.history[0].metadata).toMatchObject({ import: true, after: { tag: "LT-1" } });
    expect((await listAssets(tenantId, { view: "leavers" })).assets.map((a) => a.tag)).toEqual([
      "LT-3",
    ]);
    // Nobody is told about equipment they had already.
    expect(await db.notification.count({ where: { tenantId } })).toBe(0);
    const events = await db.auditEvent.groupBy({
      by: ["action"],
      where: { tenantId, actorUserId: admin.actorUserId },
      _count: true,
      orderBy: { action: "asc" },
    });
    expect(events.map((e) => [e.action, e._count])).toEqual([
      ["asset.created", 6],
      ["department.created", 1],
      ["location.created", 1],
    ]);
  });

  it("skips and never changes existing assets", async () => {
    await load("Tag,Category,Model\nLT-1,Laptop,Old");
    const again = await load("Tag,Category,Model\nlt-1,Phone,New\nLT-2,Laptop,");
    expect(again).toMatchObject({ saved: true, add: 1, skipped: 1 });
    expect((await stored()).map((a) => [a.tag, a.model])).toEqual([
      ["LT-1", "Old"],
      ["LT-2", null],
    ]);
  });

  it("reports every problem with its row and column, and saves nothing", async () => {
    await load("Tag,Category,Serial\nLT-0,Laptop,TAKEN");
    const tomorrow = toDay(addDays(NOW, 2));
    const r = await load(
      [
        "Tag,Category,Serial,Status,Employee,Received on,Location,Cost,Currency,Purchase date,Warranty ends",
        ",Laptop,,,,,,,,,",
        "A1,Spaceship,,,,,,,,,",
        "A2,Laptop,taken,,,,,,,,",
        "A3,Laptop,N1,,,,,,,,",
        "A4,Laptop,n1,,,,,,,,",
        "A5,Laptop,,Broken,,,,,,,",
        "A6,Laptop,,,E99,,,,,,",
        // Employees of another organisation are unknown here.
        "A7,Laptop,,,X9,,,,,,",
        "A8,Laptop,,In stock,E1,,,,,,",
        `A9,Laptop,,,E1,${tomorrow},,,,,`,
        "B1,Laptop,,,,2024-01-01,,,,,",
        "B2,Laptop,,,,,Nowhere,,,,",
        'B3,Laptop,,,,,,"12,50",EUR,,',
        "B4,Laptop,,,,,,100,,,",
        "B5,Laptop,,,,,,,,2024-02-30,",
        "B6,Laptop,,,,,,,,2024-02-01,2024-01-01",
        "b6,Laptop,,,,,,,,,",
        "B 7,Laptop,,,,,,,,,",
      ].join("\n"),
    );
    expect(problems(r)).toEqual([
      [2, "Asset tag"],
      [3, "Category"],
      [4, "Serial number"],
      [6, "Serial number"],
      [7, "Status"],
      [8, "Employee ID or work email"],
      [9, "Employee ID or work email"],
      [10, "Status"],
      [11, "Received on"],
      [12, "Received on"],
      [13, "Location"],
      [14, "Cost"],
      [15, "Currency"],
      [16, "Purchase date"],
      [17, "Warranty ends"],
      [18, "Asset tag"],
      [19, "Asset tag"],
    ]);
    expect(r.saved).toBe(false);
    expect(await stored()).toHaveLength(1);
  });

  it("leaves out what the organisation does not have", async () => {
    await setFeatures(
      ALL_SWITCHES.filter(
        (k) => !["assets.assignments", "assets.own_equipment", "assets.purchases"].includes(k),
      ),
    );
    const r = await load("Tag,Category,Employee,Cost\nLT-1,Laptop,E99,abc");
    expect(r).toMatchObject({ saved: true, problems: [] });
    expect(r.notes).toHaveLength(2);
    const [a] = await stored();
    expect(a).toMatchObject({ status: "IN_USE", purchaseCost: null, assignments: [] });

    await setFeatures(ALL_SWITCHES.filter((k) => k !== "assets.import"));
    expect(await load("Tag,Category\nLT-9,Laptop")).toMatchObject({ saved: false, add: 0 });
    expect(await stored()).toHaveLength(1);
  });

  it("accepts its own example file, and a full one", async () => {
    const [head, laptop, printer] = ASSET_EXAMPLE;
    const example = toCsv([head, laptop.map((c) => (c === "EMP-001" ? "E1" : c)), printer]);
    expect(await load(example, true, { createMissing: true })).toMatchObject({
      add: 2,
      problems: [],
    });
    const rows = Array.from({ length: 2000 }, (_, i) => `BULK-${i},Phone,SN${i},E1`);
    expect(await load(["Tag,Category,Serial,Employee", ...rows].join("\n"))).toMatchObject({
      saved: true,
      add: 2000,
    });
    expect(await db.assetAssignment.count({ where: { tenantId } })).toBe(2001);
  });
});
