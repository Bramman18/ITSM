import "server-only";
import { entityHistory, withoutFields } from "@/modules/platform/audit/query";
import { addDays, toDay } from "@/modules/platform/dates";
import { tenantSwitches } from "@/modules/platform/features/service";
import { withTenant, type Tx } from "@/server/db";
import { COST_FIELDS } from "./fields";
import { ENDING_SOON_DAYS, hasEnded, tooMany, type LicenceView } from "./rules";
import { asInput, withoutLicence } from "./service";

/** Reading software licences (US-307 to US-309). Callers must have checked `asset:read`. */

const nameOf = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`;

export interface LicenceFilters {
  /** Words matched against the licence and the application. */
  q?: string;
  /** By default everything that has not ended. */
  view?: LicenceView;
  applicationId?: string;
}

/**
 * All matching licences without pages: organisations have tens or hundreds, and whether
 * more is used than bought can only be compared after counting.
 */
export async function listLicences(
  tenantId: string,
  { q = "", view, applicationId }: LicenceFilters = {},
  now = new Date(),
) {
  const words = q.trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const today = toDay(now);
  const soon = toDay(addDays(now, ENDING_SOON_DAYS));
  return withTenant(tenantId, async (tx) => {
    const people = (await tenantSwitches(tx, tenantId)).has("assets.licence_people");
    const rows = await tx.licence.findMany({
      where: {
        tenantId,
        ...(applicationId ? { applicationId } : {}),
        AND: words.map((w) => {
          const contains = { contains: w, mode: "insensitive" as const };
          return { OR: [{ name: contains }, { application: { name: contains } }] };
        }),
      },
      include: {
        application: { select: { id: true, name: true } },
        _count: { select: { assignments: { where: { removedAt: null } } } },
      },
      orderBy: [{ application: { name: "asc" } }, { name: "asc" }],
    });
    const withLeavers = new Set(
      people
        ? (
            await tx.licenceAssignment.findMany({
              where: { tenantId, removedAt: null, employee: { status: "EXITED" } },
              select: { licenceId: true },
              distinct: ["licenceId"],
            })
          ).map((a) => a.licenceId)
        : [],
    );
    return rows
      .map((r) => {
        const endDate = r.endDate && toDay(r.endDate);
        const used = people ? r._count.assignments : null;
        return {
          id: r.id,
          name: r.name,
          application: r.application,
          type: r.type,
          seats: r.seats,
          used,
          tooMany: tooMany(r.seats, used ?? 0),
          leavers: withLeavers.has(r.id),
          endDate,
          ended: hasEnded(endDate, today),
          endsSoon: endDate !== null && endDate >= today && endDate <= soon,
        };
      })
      .filter((l) => {
        if (view === "ended") return l.ended;
        if (view === "leavers") return l.leavers;
        if (l.ended) return false;
        return view === "ending" ? l.endsSoon : view === "over" ? l.tooMany > 0 : true;
      });
  });
}

export async function getLicence(tenantId: string, id: string, now = new Date()) {
  const today = toDay(now);
  const found = await withTenant(tenantId, async (tx) => {
    const on = await tenantSwitches(tx, tenantId);
    const row = await tx.licence.findFirst({
      where: { tenantId, id },
      include: {
        application: { select: { name: true } },
        assignments: {
          where: { removedAt: null },
          include: {
            employee: { select: { id: true, firstName: true, lastName: true, status: true } },
          },
          orderBy: [{ employee: { lastName: "asc" } }, { employee: { firstName: "asc" } }],
        },
      },
    });
    if (!row) return null;
    return { row, on, missing: await withoutLicence(tx, on, tenantId, row.applicationId, today) };
  });
  if (!found) return null;
  const { row, on, missing } = found;
  const people = on.has("assets.licence_people");
  const costs = on.has("assets.purchases");
  const values = asInput(row);
  if (!costs) for (const k of COST_FIELDS) values[k] = null;
  const history = await entityHistory(tenantId, "Licence", id);
  return {
    id: row.id,
    values,
    application: row.application.name,
    ended: hasEnded(values.endDate, today),
    /** Null when the organisation does not record who uses licences. */
    people: people
      ? row.assignments.map((a) => ({
          id: a.id,
          employee: {
            id: a.employee.id,
            name: nameOf(a.employee),
            left: a.employee.status === "EXITED",
          },
          since: a.givenAt,
        }))
      : null,
    /** People with access to the application and no valid licence for it. */
    missing: missing.map((e) => ({ id: e.id, name: nameOf(e) })),
    history: withoutFields(history, [...(people ? [] : ["people"]), ...(costs ? [] : COST_FIELDS)]),
  };
}

/** The applications a licence can be for: those in use, and the one it is for already. */
export async function applicationChoices(tenantId: string, keepId?: string) {
  const rows = await withTenant(tenantId, (tx) =>
    tx.application.findMany({
      where: { tenantId, OR: [{ status: "ACTIVE" }, ...(keepId ? [{ id: keepId }] : [])] },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
    }),
  );
  return rows.map((a) => ({ value: a.id, label: a.name }));
}

/** The licences an employee has now; nothing when the organisation does not record it. */
export async function licencesOf(tx: Tx, tenantId: string, employeeId: string) {
  if (!(await tenantSwitches(tx, tenantId)).has("assets.licence_people")) return [];
  const rows = await tx.licenceAssignment.findMany({
    where: { tenantId, employeeId, removedAt: null },
    select: {
      licence: { select: { id: true, name: true, application: { select: { name: true } } } },
    },
    orderBy: [{ licence: { application: { name: "asc" } } }, { licence: { name: "asc" } }],
  });
  return rows.map(({ licence: l }) => ({ id: l.id, name: `${l.application.name}: ${l.name}` }));
}

/** The same for an employee's page. */
export const employeeLicences = (tenantId: string, employeeId: string) =>
  withTenant(tenantId, (tx) => licencesOf(tx, tenantId, employeeId));
