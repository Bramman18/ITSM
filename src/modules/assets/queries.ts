import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { entityHistory, withoutFields } from "@/modules/platform/audit/query";
import { addDays, fromDay, toDay } from "@/modules/platform/dates";
import { tenantSwitches } from "@/modules/platform/features/service";
import { withTenant, type Tx } from "@/server/db";
import { PURCHASE_FIELDS } from "./fields";
import { WARRANTY_SOON_DAYS, describeAsset, type AssetCategory, type AssetStatus } from "./rules";
import { asInput, stateOf } from "./service";

/** Reading the asset register (US-301 to US-305). Callers must have checked `asset:read`. */

export const ASSET_PAGE_SIZE = 50;

const person = { id: true, firstName: true, lastName: true, status: true } as const;
const nameOf = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`;
const holder = {
  assignments: { where: { untilDate: null }, include: { employee: { select: person } } },
} as const satisfies Prisma.AssetInclude;

export const ASSET_VIEWS = ["leavers", "warranty"] as const;

export interface AssetFilters {
  /** Words matched against tag, serial number, manufacturer, model and who has it. */
  q?: string;
  /** A status, or "all"; by default retired equipment is hidden. */
  status?: AssetStatus | "all";
  category?: AssetCategory;
  /** Still with somebody who left, or a warranty that ends soon. */
  view?: (typeof ASSET_VIEWS)[number];
  page?: number;
}

export async function listAssets(tenantId: string, filters: AssetFilters = {}, now = new Date()) {
  const words = (filters.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const page = Math.max(1, Math.min(filters.page ?? 1, 1000));
  return withTenant(tenantId, async (tx) => {
    const on = await tenantSwitches(tx, tenantId);
    const people = on.has("assets.assignments");
    const today = fromDay(toDay(now));
    const where: Prisma.AssetWhereInput = {
      tenantId,
      ...(filters.status === "all" ? {} : { status: filters.status ?? { not: "RETIRED" } }),
      ...(filters.category ? { category: filters.category } : {}),
      ...(filters.view === "leavers" && people
        ? { assignments: { some: { untilDate: null, employee: { status: "EXITED" } } } }
        : {}),
      ...(filters.view === "warranty" && on.has("assets.purchases")
        ? { warrantyEnd: { gte: today, lte: addDays(today, WARRANTY_SOON_DAYS) } }
        : {}),
      // Every word must match one of the fields.
      AND: words.map((w) => {
        const contains = { contains: w, mode: "insensitive" as const };
        return {
          OR: [
            { tag: contains },
            { serialNumber: contains },
            { manufacturer: contains },
            { model: contains },
            ...(people
              ? [
                  {
                    assignments: {
                      some: {
                        untilDate: null,
                        employee: { OR: [{ firstName: contains }, { lastName: contains }] },
                      },
                    },
                  },
                ]
              : []),
          ],
        };
      }),
    };
    const total = await tx.asset.count({ where });
    const rows = await tx.asset.findMany({
      where,
      include: { ...holder, location: { select: { name: true } } },
      orderBy: { tag: "asc" },
      skip: (page - 1) * ASSET_PAGE_SIZE,
      take: ASSET_PAGE_SIZE,
    });
    return {
      total,
      page,
      pages: Math.max(1, Math.ceil(total / ASSET_PAGE_SIZE)),
      assets: rows.map((a) => {
        const e = people ? a.assignments[0]?.employee : undefined;
        return {
          id: a.id,
          tag: a.tag,
          category: a.category,
          name: [a.manufacturer, a.model].filter(Boolean).join(" ") || null,
          status: a.status,
          location: a.location?.name ?? null,
          holder: e ? { id: e.id, name: nameOf(e), left: e.status === "EXITED" } : null,
        };
      }),
    };
  });
}

export async function getAsset(tenantId: string, id: string) {
  const found = await withTenant(tenantId, async (tx) => {
    const on = await tenantSwitches(tx, tenantId);
    const row = await tx.asset.findFirst({
      where: { tenantId, id },
      include: {
        department: { select: { name: true } },
        location: { select: { name: true } },
        assignments: {
          include: { employee: { select: person } },
          orderBy: [{ fromDate: "desc" }, { createdAt: "desc" }],
        },
      },
    });
    return row && { row, on };
  });
  if (!found) return null;
  const { row, on } = found;
  const people = on.has("assets.assignments");
  const purchases = on.has("assets.purchases");
  const periods = people
    ? row.assignments.map((p) => ({
        id: p.id,
        employee: {
          id: p.employee.id,
          name: nameOf(p.employee),
          left: p.employee.status === "EXITED",
        },
        from: p.fromDate,
        until: p.untilDate,
        note: p.note,
        endNote: p.endNote,
      }))
    : [];
  const values = asInput(row);
  if (!purchases) for (const k of PURCHASE_FIELDS) values[k] = null;
  const history = await entityHistory(tenantId, "Asset", id);
  return {
    id: row.id,
    values,
    title: describeAsset(row),
    status: row.status,
    state: stateOf({
      status: row.status,
      assignments: row.assignments.filter((p) => p.untilDate === null),
    }),
    department: row.department?.name ?? null,
    location: row.location?.name ?? null,
    holder: periods.find((p) => p.until === null) ?? null,
    periods,
    history: withoutFields(history, [
      ...(people ? [] : ["holderId"]),
      ...(purchases ? [] : PURCHASE_FIELDS),
    ]),
  };
}

/** The currency used last, so it need not be typed for every purchase. */
export async function lastCurrency(tenantId: string): Promise<string | null> {
  const row = await withTenant(tenantId, (tx) =>
    tx.asset.findFirst({
      where: { tenantId, currency: { not: null } },
      orderBy: { createdAt: "desc" },
      select: { currency: true },
    }),
  );
  return row?.currency ?? null;
}

const summary = {
  asset: { select: { id: true, tag: true, category: true, manufacturer: true, model: true } },
} as const satisfies Prisma.AssetAssignmentInclude;

/** What an employee has now; nothing when the organisation does not record it. */
export async function equipmentOf(tx: Tx, tenantId: string, employeeId: string) {
  if (!(await tenantSwitches(tx, tenantId)).has("assets.assignments")) return [];
  const rows = await tx.assetAssignment.findMany({
    where: { tenantId, employeeId, untilDate: null },
    include: summary,
    orderBy: { asset: { tag: "asc" } },
  });
  return rows.map((r) => ({ id: r.asset.id, tag: r.asset.tag, name: describeAsset(r.asset) }));
}

/** The same for an employee's page. */
export const employeeEquipment = (tenantId: string, employeeId: string) =>
  withTenant(tenantId, (tx) => equipmentOf(tx, tenantId, employeeId));

/** What the signed-in person has (US-305). Needs no permission: it is only about them. */
export async function myEquipment(tenantId: string, userId: string) {
  return withTenant(tenantId, async (tx) => {
    if (!(await tenantSwitches(tx, tenantId)).has("assets.own_equipment")) return [];
    const rows = await tx.assetAssignment.findMany({
      where: { tenantId, untilDate: null, employee: { membership: { is: { userId } } } },
      include: { asset: { select: { ...summary.asset.select, serialNumber: true } } },
      orderBy: { asset: { tag: "asc" } },
    });
    return rows.map((r) => ({
      id: r.id,
      tag: r.asset.tag,
      name: describeAsset(r.asset),
      serialNumber: r.asset.serialNumber,
      since: r.fromDate,
    }));
  });
}
