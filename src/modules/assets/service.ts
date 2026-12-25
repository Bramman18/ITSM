import "server-only";
import { Prisma, type Asset } from "@/generated/prisma/client";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { addDays, fromDay, toDay } from "@/modules/platform/dates";
import { tenantSwitches } from "@/modules/platform/features/service";
import { notify } from "@/modules/platform/notifications/service";
import { withTenant, type Tx } from "@/server/db";
import { ASSET_FIELDS, PURCHASE_FIELDS, type AssetInput } from "./fields";
import {
  canHandOver,
  describeAsset,
  keepsHolder,
  needsReason,
  type AssetStatus,
  type FIRST_STATUSES,
} from "./rules";

/**
 * The register of IT equipment: recording it, handing it to employees and following its
 * status (US-301 to US-304). Reading is in `queries.ts`.
 *
 * Callers must have checked `asset:manage`. Changes lock the tenant row, as employee
 * changes do, so equipment cannot be handed to somebody who is being marked as left.
 * Who has an asset is its assignment without an end date; the database allows only one.
 * With `assets.purchases` off, purchase details are neither shown nor changed, and with
 * `assets.assignments` off nothing can be handed over; what is stored is kept.
 */

export type AssetError =
  | "feature_off"
  | "not_found"
  | "no_organisation"
  | "tag_taken"
  | "serial_taken"
  | "department_not_found"
  | "location_not_found"
  | "employee_not_found"
  | "employee_left"
  | "same_holder"
  | "not_available"
  | "date_in_future"
  | "date_too_early"
  | "changed_meanwhile"
  | "same_status"
  | "reason_required";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: AssetError };

class Refused extends Error {
  constructor(readonly code: AssetError) {
    super(code);
  }
}

type Switches = Awaited<ReturnType<typeof tenantSwitches>>;

/** Run a change under the tenant lock; expected problems become typed results. */
async function change<T>(
  tenantId: string,
  work: (tx: Tx, on: Switches) => Promise<T>,
): Promise<Result<T>> {
  try {
    return await withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
      const on = await tenantSwitches(tx, tenantId);
      if (!on.has("assets")) throw new Refused("feature_off");
      return { ok: true, ...(await work(tx, on)) };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code };
    throw err;
  }
}

const event = (
  tenantId: string,
  assetId: string,
  what: string,
  actor: Actor,
  metadata: object,
) => ({
  action: `asset.${what}`,
  tenantId,
  actorUserId: actor.actorUserId,
  entityType: "Asset",
  entityId: assetId,
  metadata: metadata as Prisma.InputJsonObject,
  ipAddress: actor.ipAddress,
});

// ─────────────────────────────────────────────────────────────
// Recording (US-301, US-304)
// ─────────────────────────────────────────────────────────────

/** A stored row as the same text the form uses, so changes can be compared and audited. */
export function asInput(row: Asset): AssetInput {
  return {
    tag: row.tag,
    category: row.category,
    manufacturer: row.manufacturer,
    model: row.model,
    serialNumber: row.serialNumber,
    departmentId: row.departmentId,
    locationId: row.locationId,
    notes: row.notes,
    supplier: row.supplier,
    orderNumber: row.orderNumber,
    purchaseDate: row.purchaseDate && toDay(row.purchaseDate),
    purchaseCost: row.purchaseCost && row.purchaseCost.toFixed(2),
    currency: row.currency,
    warrantyEnd: row.warrantyEnd && toDay(row.warrantyEnd),
  };
}

/** Only known fields are written and audited, whatever else the caller passed. */
function clean(input: AssetInput): AssetInput {
  const v = Object.fromEntries(
    ASSET_FIELDS.map((k) => [k, input[k] ?? null]),
  ) as unknown as AssetInput;
  if (v.purchaseCost !== null) v.purchaseCost = new Prisma.Decimal(v.purchaseCost).toFixed(2);
  return v;
}

export const toData = (v: AssetInput) => ({
  ...v,
  purchaseDate: v.purchaseDate && fromDay(v.purchaseDate),
  warrantyEnd: v.warrantyEnd && fromDay(v.warrantyEnd),
});

function keepPurchase(v: AssetInput, before: AssetInput | null) {
  for (const k of PURCHASE_FIELDS) v[k] = before?.[k] ?? null;
}

/** Unique tag and serial number, and a department and location of this tenant. */
async function check(tx: Tx, tenantId: string, v: AssetInput, selfId: string | null) {
  const others = { tenantId, ...(selfId ? { id: { not: selfId } } : {}) };
  const same = (value: string) => ({ equals: value, mode: "insensitive" as const });
  if (await tx.asset.count({ where: { ...others, tag: same(v.tag) } }))
    throw new Refused("tag_taken");
  if (
    v.serialNumber &&
    (await tx.asset.count({ where: { ...others, serialNumber: same(v.serialNumber) } }))
  )
    throw new Refused("serial_taken");
  if (v.departmentId && !(await tx.department.count({ where: { tenantId, id: v.departmentId } })))
    throw new Refused("department_not_found");
  if (v.locationId && !(await tx.location.count({ where: { tenantId, id: v.locationId } })))
    throw new Refused("location_not_found");
}

export async function createAsset(
  tenantId: string,
  input: AssetInput,
  status: (typeof FIRST_STATUSES)[number],
  actor: Actor,
): Promise<Result<{ id: string }>> {
  const v = clean(input);
  return change(tenantId, async (tx, on) => {
    const organisation = await tx.organisation.findFirst({
      where: { tenantId },
      orderBy: { createdAt: "asc" },
      select: { id: true },
    });
    if (!organisation) throw new Refused("no_organisation");
    if (!on.has("assets.purchases")) keepPurchase(v, null);
    await check(tx, tenantId, v, null);
    const { id } = await tx.asset.create({
      data: { tenantId, organisationId: organisation.id, status, ...toData(v) },
      select: { id: true },
    });
    await writeAudit(event(tenantId, id, "created", actor, { after: { ...v, status } }), tx);
    return { id };
  });
}

export async function updateAsset(
  tenantId: string,
  id: string,
  input: AssetInput,
  actor: Actor,
): Promise<Result<{ changed: boolean }>> {
  const v = clean(input);
  return change(tenantId, async (tx, on) => {
    const row = await tx.asset.findFirst({ where: { tenantId, id } });
    if (!row) throw new Refused("not_found");
    const before = asInput(row);
    if (!on.has("assets.purchases")) keepPurchase(v, before);
    const changed = ASSET_FIELDS.filter((k) => before[k] !== v[k]);
    if (changed.length === 0) return { changed: false };
    await check(tx, tenantId, v, id);
    await tx.asset.update({ where: { id }, data: toData(v) });
    const side = (from: AssetInput) => Object.fromEntries(changed.map((k) => [k, from[k]]));
    await writeAudit(
      event(tenantId, id, "updated", actor, { before: side(before), after: side(v) }),
      tx,
    );
    return { changed: true };
  });
}

// ─────────────────────────────────────────────────────────────
// Who has it, and its status (US-302, US-303)
// ─────────────────────────────────────────────────────────────

const holderInclude = {
  assignments: {
    where: { untilDate: null },
    include: { employee: { select: { membership: { select: { userId: true } } } } },
  },
} as const satisfies Prisma.AssetInclude;
type Held = Prisma.AssetGetPayload<{ include: typeof holderInclude }>;

/** Stands for the state a person saw, so a click never overwrites a newer change. */
export const stateOf = (a: { status: AssetStatus; assignments: { id: string }[] }) =>
  `${a.status}:${a.assignments[0]?.id ?? ""}`;

async function load(tx: Tx, tenantId: string, id: string, seen: string): Promise<Held> {
  const asset = await tx.asset.findFirst({ where: { tenantId, id }, include: holderInclude });
  if (!asset) throw new Refused("not_found");
  if (stateOf(asset) !== seen) throw new Refused("changed_meanwhile");
  return asset;
}

/** Tell employees with a sign-in account what is recorded about them. */
async function tell(
  tx: Tx,
  on: Switches,
  asset: Held,
  membership: { userId: string } | null,
  type: string,
  title: string,
  actor: Actor,
) {
  if (!on.has("assets.own_equipment") || !membership) return;
  await notify(
    {
      tenantId: asset.tenantId,
      recipientUserIds: [membership.userId],
      actorUserId: actor.actorUserId,
      type,
      title,
      body: `${describeAsset(asset)}, tag ${asset.tag}. Tell your IT team if this is wrong.`,
      link: "/app",
    },
    tx,
  );
}

export interface HandOver {
  assetId: string;
  seen: string;
  employeeId: string;
  /** The day they received it, `YYYY-MM-DD`; earlier days are for what they had already. */
  date: string;
  note: string | null;
}

/** Give an asset to an employee; whoever had it until now hands it on (US-302). */
export async function handOver(
  tenantId: string,
  input: HandOver,
  actor: Actor,
  now = new Date(),
): Promise<Result> {
  return change(tenantId, async (tx, on) => {
    if (!on.has("assets.assignments")) throw new Refused("feature_off");
    const asset = await load(tx, tenantId, input.assetId, input.seen);
    if (!canHandOver(asset.status)) throw new Refused("not_available");
    const employee = await tx.employee.findFirst({
      where: { tenantId, id: input.employeeId },
      select: { status: true, membership: { select: { userId: true } } },
    });
    if (!employee) throw new Refused("employee_not_found");
    if (employee.status === "EXITED") throw new Refused("employee_left");
    const holder = asset.assignments.at(0) ?? null;
    if (holder?.employeeId === input.employeeId) throw new Refused("same_holder");

    // Dates are in UTC here, so east of it "today" may already be tomorrow.
    if (input.date > toDay(addDays(now, 1))) throw new Refused("date_in_future");
    const last = await tx.assetAssignment.findFirst({
      where: { tenantId, assetId: asset.id, untilDate: { not: null } },
      orderBy: { untilDate: "desc" },
    });
    const earliest = holder?.fromDate ?? last?.untilDate;
    if (earliest && input.date < toDay(earliest)) throw new Refused("date_too_early");

    const day = fromDay(input.date);
    if (holder)
      await tx.assetAssignment.update({
        where: { id: holder.id },
        data: { untilDate: day, takenBackById: actor.actorUserId, endNote: "Handed on." },
      });
    await tx.assetAssignment.create({
      data: {
        tenantId,
        assetId: asset.id,
        employeeId: input.employeeId,
        fromDate: day,
        handedOverById: actor.actorUserId,
        note: input.note,
      },
    });
    if (asset.status !== "IN_USE")
      await tx.asset.update({ where: { id: asset.id }, data: { status: "IN_USE" } });

    const moved = asset.status !== "IN_USE";
    await writeAudit(
      event(tenantId, asset.id, "holder.updated", actor, {
        before: {
          holderId: holder?.employeeId ?? null,
          ...(moved ? { status: asset.status } : {}),
        },
        after: { holderId: input.employeeId, ...(moved ? { status: "IN_USE" } : {}) },
        date: input.date,
        ...(input.note ? { note: input.note } : {}),
      }),
      tx,
    );
    if (holder)
      await tell(
        tx,
        on,
        asset,
        holder.employee.membership,
        "asset.returned",
        "Equipment is no longer recorded as yours",
        actor,
      );
    await tell(
      tx,
      on,
      asset,
      employee.membership,
      "asset.handed_over",
      "Equipment was handed to you",
      actor,
    );
    return {};
  });
}

export interface StatusChange {
  assetId: string;
  seen: string;
  status: AssetStatus;
  note: string | null;
}

/** Take back, repair, report lost, retire, or bring back into use (US-303). */
export async function changeStatus(
  tenantId: string,
  input: StatusChange,
  actor: Actor,
  now = new Date(),
): Promise<Result> {
  const { status, note } = input;
  return change(tenantId, async (tx, on) => {
    const asset = await load(tx, tenantId, input.assetId, input.seen);
    if (asset.status === status) throw new Refused("same_status");
    if (needsReason(status) && !note) throw new Refused("reason_required");
    const holder = asset.assignments.at(0) ?? null;
    const ends = holder !== null && !keepsHolder(status);
    if (ends) {
      const today = fromDay(toDay(now));
      await tx.assetAssignment.update({
        where: { id: holder.id },
        data: {
          untilDate: today < holder.fromDate ? holder.fromDate : today,
          takenBackById: actor.actorUserId,
          endNote: note,
        },
      });
    }
    await tx.asset.update({ where: { id: asset.id }, data: { status } });
    await writeAudit(
      event(tenantId, asset.id, "status.updated", actor, {
        before: { status: asset.status, ...(ends ? { holderId: holder.employeeId } : {}) },
        after: { status, ...(ends ? { holderId: null } : {}) },
        ...(note ? { note } : {}),
      }),
      tx,
    );
    if (ends)
      await tell(
        tx,
        on,
        asset,
        holder.employee.membership,
        "asset.returned",
        "Equipment is no longer recorded as yours",
        actor,
      );
    return {};
  });
}
