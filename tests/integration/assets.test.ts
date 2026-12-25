/** IT assets: recording, handing over, status, purchases, own equipment (US-301 to US-305). */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ASSET_FIELDS, type AssetInput } from "@/modules/assets/fields";
import {
  employeeEquipment,
  getAsset,
  lastCurrency,
  listAssets,
  myEquipment,
} from "@/modules/assets/queries";
import type { AssetStatus } from "@/modules/assets/rules";
import { changeStatus, createAsset, handOver, updateAsset } from "@/modules/assets/service";
import { getChecklist } from "@/modules/checklists/queries";
import { startChecklist } from "@/modules/checklists/service";
import { addDays, toDay } from "@/modules/platform/dates";
import { ALL_SWITCHES } from "@/modules/platform/features/catalogue";
import {
  createDepartment,
  createLocation,
  deleteDepartment,
  deleteLocation,
} from "@/modules/platform/organisation/service";
import { createTenant, setTenantFeatures } from "@/modules/platform/tenants/service";
import { withTenant } from "@/server/db";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const as = (userId: string) => ({ actorUserId: userId, ipAddress: null });
const NOW = new Date();
const TODAY = toDay(NOW);
const day = (days: number) => toDay(addDays(NOW, days));

let tenantId: string;
let otherTenantId: string;
let platformId: string;
/** Runs the register; has no employee record. */
let itId: string;
const user = {} as Record<"ann" | "ben", string>;
const employee = {} as Record<"ann" | "ben" | "gone", string>;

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

async function makeEmployee(name: "ann" | "ben" | "gone", withAccount: boolean) {
  const org = await db.organisation.findFirstOrThrow({ where: { tenantId } });
  let membershipId: string | undefined;
  if (withAccount) {
    const u = await db.user.create({
      data: { email: email(name), displayName: name, status: "ACTIVE", passwordHash: "x" },
    });
    user[name as "ann" | "ben"] = u.id;
    const m = await db.membership.create({ data: { tenantId, userId: u.id, status: "ACTIVE" } });
    membershipId = m.id;
  }
  const left = name === "gone";
  const e = await db.employee.create({
    data: {
      tenantId,
      organisationId: org.id,
      employeeNumber: `E-${name}`,
      firstName: name,
      lastName: "Test",
      startDate: new Date("2024-01-15"),
      membershipId,
      ...(left ? { status: "EXITED", exitDate: new Date("2025-01-15") } : {}),
    },
  });
  employee[name] = e.id;
}

async function setFeatures(keys: readonly string[]) {
  const r = await setTenantFeatures({ tenantId, keys: [...keys] }, as(platformId));
  if (!r.ok) throw new Error("switches not saved");
}
const without = (...off: string[]) => setFeatures(ALL_SWITCHES.filter((k) => !off.includes(k)));

const input = (over: Partial<AssetInput> = {}): AssetInput => ({
  ...(Object.fromEntries(ASSET_FIELDS.map((k) => [k, null])) as unknown as AssetInput),
  tag: `T-${randomUUID().slice(0, 8)}`,
  category: "LAPTOP",
  manufacturer: "Dell",
  model: "Latitude",
  ...over,
});
async function made(over: Partial<AssetInput> = {}, status: "IN_STOCK" | "IN_USE" = "IN_STOCK") {
  const r = await createAsset(tenantId, input(over), status, as(itId));
  if (!r.ok) throw new Error(r.error);
  return r.id;
}
async function read(id: string) {
  const a = await getAsset(tenantId, id);
  if (!a) throw new Error("no asset");
  return a;
}
const give = async (
  id: string,
  who: "ann" | "ben" | "gone",
  date = TODAY,
  note: string | null = null,
) =>
  handOver(
    tenantId,
    { assetId: id, seen: (await read(id)).state, employeeId: employee[who], date, note },
    as(itId),
  );
const set = async (id: string, status: AssetStatus, note: string | null = null) =>
  changeStatus(tenantId, { assetId: id, seen: (await read(id)).state, status, note }, as(itId));
const refused = (error: string) => ({ ok: false, error });
const told = (userId: string) =>
  db.notification.findMany({
    where: { tenantId, recipientUserId: userId },
    orderBy: { createdAt: "asc" },
  });

beforeAll(async () => {
  const make = (name: string) =>
    db.user.create({
      data: { email: email(name), displayName: name, status: "ACTIVE", passwordHash: "x" },
    });
  platformId = (await make("platform")).id;
  tenantId = await makeTenant("assets");
  otherTenantId = await makeTenant("assets-other");
  itId = (await make("it")).id;
  await makeEmployee("ann", true);
  await makeEmployee("ben", true);
  await makeEmployee("gone", false);
});

beforeEach(async () => {
  await db.asset.deleteMany({ where: { tenantId } });
  await db.notification.deleteMany({ where: { tenantId } });
  await setFeatures(ALL_SWITCHES);
});

afterAll(async () => {
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  const userIds = users.map((u) => u.id);
  const tenantIds = [tenantId, otherTenantId].filter(Boolean);
  await purgeAuditEvents({
    OR: [{ tenantId: { in: tenantIds } }, { actorUserId: { in: userIds } }],
  });
  await db.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await disconnect();
});

describe("recording (US-301)", () => {
  it("adds and changes an asset, with history of only what changed", async () => {
    const v = input({ serialNumber: "SN-1" });
    const r = await createAsset(tenantId, v, "IN_STOCK", as(itId));
    if (!r.ok) throw new Error(r.error);
    expect(await updateAsset(tenantId, r.id, v, as(itId))).toEqual({ ok: true, changed: false });
    expect(await updateAsset(tenantId, r.id, { ...v, model: "XPS" }, as(itId))).toEqual({
      ok: true,
      changed: true,
    });
    const a = await read(r.id);
    expect(a.title).toBe("Laptop Dell XPS");
    expect(a.history.map((h) => h.action)).toEqual(["asset.updated", "asset.created"]);
    expect(a.history[0].metadata).toMatchObject({
      before: { model: "Latitude" },
      after: { model: "XPS" },
    });
  });

  it("refuses a tag or serial number used already, whatever the case", async () => {
    await made({ tag: "LT-1", serialNumber: "abc" });
    const create = (over: Partial<AssetInput>) =>
      createAsset(tenantId, input(over), "IN_STOCK", as(itId));
    expect(await create({ tag: "lt-1" })).toEqual(refused("tag_taken"));
    expect(await create({ serialNumber: "ABC" })).toEqual(refused("serial_taken"));
    // Another organisation has its own numbers.
    const other = await createAsset(otherTenantId, input({ tag: "LT-1" }), "IN_STOCK", as(itId));
    expect(other.ok).toBe(true);
    // The database enforces it too.
    const org = await db.organisation.findFirstOrThrow({ where: { tenantId } });
    await expect(
      db.asset.create({
        data: { tenantId, organisationId: org.id, tag: "Lt-1", category: "OTHER" },
      }),
    ).rejects.toThrow();
  });

  it("keeps organisations apart", async () => {
    const id = await made();
    const place = await createLocation(
      otherTenantId,
      {
        name: "Elsewhere",
        addressLine1: null,
        addressLine2: null,
        city: null,
        region: null,
        postalCode: null,
        country: null,
      },
      as(itId),
    );
    if (!place.ok) throw new Error(place.error);
    expect(await updateAsset(tenantId, id, input({ locationId: place.id }), as(itId))).toEqual(
      refused("location_not_found"),
    );
    const { state } = await read(id);
    expect(await getAsset(otherTenantId, id)).toBeNull();
    expect(await updateAsset(otherTenantId, id, input(), as(itId))).toEqual(refused("not_found"));
    expect(
      await changeStatus(
        otherTenantId,
        { assetId: id, seen: state, status: "LOST", note: "x" },
        as(itId),
      ),
    ).toEqual(refused("not_found"));
    expect(await withTenant(otherTenantId, (tx) => tx.asset.count({ where: { id } }))).toBe(0);
  });

  it("blocks removing a department or location with equipment", async () => {
    const d = await createDepartment(
      tenantId,
      { name: "Lab", code: null, costCentre: null, parentId: null },
      as(itId),
    );
    const l = await createLocation(
      tenantId,
      {
        name: "Store",
        addressLine1: null,
        addressLine2: null,
        city: null,
        region: null,
        postalCode: null,
        country: null,
      },
      as(itId),
    );
    if (!d.ok || !l.ok) throw new Error("not created");
    const v = input({ departmentId: d.id, locationId: l.id });
    const r = await createAsset(tenantId, v, "IN_USE", as(itId));
    if (!r.ok) throw new Error(r.error);
    const blocked = { ok: false, error: "has_assets", count: 1 };
    expect(await deleteDepartment(tenantId, d.id, as(itId))).toEqual(blocked);
    expect(await deleteLocation(tenantId, l.id, as(itId))).toEqual(blocked);
    await updateAsset(tenantId, r.id, { ...v, departmentId: null, locationId: null }, as(itId));
    expect(await deleteDepartment(tenantId, d.id, as(itId))).toEqual({ ok: true });
    expect(await deleteLocation(tenantId, l.id, as(itId))).toEqual({ ok: true });
  });
});

describe("handing over (US-302)", () => {
  it("hands over, hands on and keeps who had it", async () => {
    const id = await made();
    expect(await give(id, "ann", day(-10), "with charger")).toEqual({ ok: true });
    expect(await read(id)).toMatchObject({
      status: "IN_USE",
      holder: { employee: { name: "ann Test" }, note: "with charger" },
    });
    expect(await give(id, "ann")).toEqual(refused("same_holder"));
    expect(await give(id, "ben", day(-11))).toEqual(refused("date_too_early"));
    expect(await give(id, "ben", day(-3))).toEqual({ ok: true });
    const a = await read(id);
    expect(
      a.periods.map((p) => [p.employee.name, toDay(p.from), p.until && toDay(p.until)]),
    ).toEqual([
      ["ben Test", day(-3), null],
      ["ann Test", day(-10), day(-3)],
    ]);
    expect(a.history[0]).toMatchObject({
      action: "asset.holder.updated",
      metadata: { before: { holderId: employee.ann }, after: { holderId: employee.ben } },
    });
    expect((await told(user.ann)).map((n) => n.type)).toEqual([
      "asset.handed_over",
      "asset.returned",
    ]);
    expect((await told(user.ben)).map((n) => n.type)).toEqual(["asset.handed_over"]);
  });

  it("refuses leavers, unknown people, future days and equipment that is gone", async () => {
    const id = await made();
    expect(await give(id, "gone")).toEqual(refused("employee_left"));
    expect(await give(id, "ann", day(2))).toEqual(refused("date_in_future"));
    const stranger = { assetId: id, seen: (await read(id)).state, date: TODAY, note: null };
    expect(await handOver(tenantId, { ...stranger, employeeId: randomUUID() }, as(itId))).toEqual(
      refused("employee_not_found"),
    );
    await set(id, "LOST", "Left on a train");
    expect(await give(id, "ann")).toEqual(refused("not_available"));
  });

  it("refuses an outdated click, and two people at once", async () => {
    const id = await made();
    const { state } = await read(id);
    const hand = (who: "ann" | "ben") =>
      handOver(
        tenantId,
        { assetId: id, seen: state, employeeId: employee[who], date: TODAY, note: null },
        as(itId),
      );
    const results = await Promise.all([hand("ann"), hand("ben")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results).toContainEqual(refused("changed_meanwhile"));
    await expect(
      db.assetAssignment.create({
        data: { tenantId, assetId: id, employeeId: employee.ann, fromDate: NOW },
      }),
    ).rejects.toThrow();
  });
});

describe("status (US-303)", () => {
  it("repairs without taking it away, and takes it back", async () => {
    const id = await made();
    await give(id, "ann", day(-5));
    expect(await set(id, "IN_REPAIR")).toEqual({ ok: true });
    expect((await read(id)).holder?.employee.name).toBe("ann Test");
    expect(await set(id, "IN_REPAIR")).toEqual(refused("same_status"));
    expect(await set(id, "IN_STOCK", "screen scratched")).toEqual({ ok: true });
    const a = await read(id);
    expect(a.holder).toBeNull();
    expect(a.periods[0]).toMatchObject({ endNote: "screen scratched" });
    expect(toDay(a.periods[0].until!)).toBe(TODAY);
    expect((await told(user.ann)).at(-1)?.type).toBe("asset.returned");
  });

  it("needs a reason for lost and retired equipment, which can come back", async () => {
    const id = await made();
    await give(id, "ben");
    expect(await set(id, "LOST")).toEqual(refused("reason_required"));
    expect(await set(id, "LOST", "Stolen")).toEqual({ ok: true });
    expect((await read(id)).holder).toBeNull();
    expect(await set(id, "IN_STOCK", "Found")).toEqual({ ok: true });
    expect(await set(id, "RETIRED", "Too old")).toEqual({ ok: true });
    expect((await listAssets(tenantId)).total).toBe(0);
    expect((await listAssets(tenantId, { status: "RETIRED" })).total).toBe(1);
    expect((await listAssets(tenantId, { status: "all" })).total).toBe(1);
  });

  it("ends no earlier than it began when received tomorrow by the calendar in UTC", async () => {
    const id = await made();
    expect(await give(id, "ann", day(1))).toEqual({ ok: true });
    expect(await set(id, "IN_STOCK")).toEqual({ ok: true });
    expect(toDay((await read(id)).periods[0].until!)).toBe(day(1));
  });
});

describe("finding (US-301, US-304)", () => {
  it("searches by tag, serial number, model and employee, and filters", async () => {
    const id = await made({ tag: "LT-7", serialNumber: "XY77", warrantyEnd: day(30) });
    await made({ tag: "PR-1", category: "PRINTER", manufacturer: "HP", warrantyEnd: day(-1) });
    await give(id, "ann");
    const tags = async (f: Parameters<typeof listAssets>[1]) =>
      (await listAssets(tenantId, f)).assets.map((a) => a.tag);
    expect(await tags({})).toEqual(["LT-7", "PR-1"]);
    for (const q of ["lt-7", "xy77", "ann test", "dell ann"])
      expect(await tags({ q })).toEqual(["LT-7"]);
    expect(await tags({ category: "PRINTER" })).toEqual(["PR-1"]);
    expect(await tags({ view: "warranty" })).toEqual(["LT-7"]);
    expect(await tags({ view: "leavers" })).toEqual([]);
    await db.employee.update({
      where: { id: employee.ann },
      data: { status: "EXITED", exitDate: NOW },
    });
    try {
      expect(await tags({ view: "leavers" })).toEqual(["LT-7"]);
    } finally {
      await db.employee.update({
        where: { id: employee.ann },
        data: { status: "ACTIVE", exitDate: null },
      });
    }
  });
});

describe("purchase and warranty (US-304)", () => {
  it("stores amounts exactly and remembers the currency", async () => {
    const v = input({ purchaseCost: "1250.5", currency: "INR", purchaseDate: "2026-01-02" });
    const r = await createAsset(tenantId, v, "IN_STOCK", as(itId));
    if (!r.ok) throw new Error(r.error);
    expect((await read(r.id)).values).toMatchObject({
      purchaseCost: "1250.50",
      purchaseDate: "2026-01-02",
    });
    // The same amount written differently is no change.
    expect(await updateAsset(tenantId, r.id, v, as(itId))).toEqual({ ok: true, changed: false });
    expect(await lastCurrency(tenantId)).toBe("INR");
  });

  it("hides and keeps the details while the option is off", async () => {
    const v = input({ supplier: "Shop", purchaseCost: "10", currency: "EUR" });
    const r = await createAsset(tenantId, v, "IN_STOCK", as(itId));
    if (!r.ok) throw new Error(r.error);
    await without("assets.purchases");
    const hidden = await read(r.id);
    expect(hidden.values).toMatchObject({ supplier: null, purchaseCost: null });
    expect(JSON.stringify(hidden.history)).not.toContain("Shop");
    expect(
      await updateAsset(tenantId, r.id, { ...v, supplier: null, model: "New" }, as(itId)),
    ).toEqual({ ok: true, changed: true });
    await setFeatures(ALL_SWITCHES);
    expect((await read(r.id)).values).toMatchObject({ supplier: "Shop", model: "New" });
  });
});

describe("own equipment and leavers (US-305)", () => {
  it("shows people only what they have", async () => {
    const id = await made({ tag: "LT-9", serialNumber: "S9" });
    await give(id, "ann");
    expect(await myEquipment(tenantId, user.ann)).toMatchObject([
      { tag: "LT-9", name: "Laptop Dell Latitude", serialNumber: "S9" },
    ]);
    expect(await myEquipment(tenantId, user.ben)).toEqual([]);
    expect(await employeeEquipment(tenantId, employee.ann)).toMatchObject([{ id, tag: "LT-9" }]);

    await without("assets.own_equipment");
    expect(await myEquipment(tenantId, user.ann)).toEqual([]);
    const before = (await told(user.ann)).length;
    await set(id, "IN_STOCK");
    expect(await told(user.ann)).toHaveLength(before);
  });

  it("lists it on the leaving checklist", async () => {
    const id = await made({ tag: "LT-10" });
    await give(id, "ann");
    const admin = await db.user.findUniqueOrThrow({ where: { email: email("assets-admin") } });
    await db.user.update({ where: { id: admin.id }, data: { status: "ACTIVE" } });
    await db.membership.updateMany({ where: { userId: admin.id }, data: { status: "ACTIVE" } });
    const c = await startChecklist(
      tenantId,
      { employeeId: employee.ann, kind: "LEAVE", date: TODAY },
      as(admin.id),
    );
    if (!c.ok) throw new Error(c.error);
    const open = async () =>
      (await getChecklist(tenantId, { id: c.id, userId: admin.id }))?.stillOpen.equipment;
    expect(await open()).toEqual(["Laptop Dell Latitude (LT-10)"]);
    await set(id, "IN_STOCK");
    expect(await open()).toEqual([]);
  });
});

describe("switches (US-123)", () => {
  it("refuses hand-overs without the option and everything without the feature", async () => {
    const id = await made();
    await give(id, "ann");
    await without("assets.assignments", "assets.own_equipment");
    expect(await give(id, "ben")).toEqual(refused("feature_off"));
    const hidden = await read(id);
    expect(hidden.holder).toBeNull();
    expect(JSON.stringify(hidden.history)).not.toContain(employee.ann);
    expect((await listAssets(tenantId, { q: "ann" })).total).toBe(0);
    expect(await employeeEquipment(tenantId, employee.ann)).toEqual([]);
    // The status still works, for example when it is lost.
    expect(await set(id, "LOST", "Gone")).toEqual({ ok: true });

    await without("assets");
    expect(await createAsset(tenantId, input(), "IN_STOCK", as(itId))).toEqual(
      refused("feature_off"),
    );
  });
});
