import "server-only";
import { Prisma, type Licence } from "@/generated/prisma/client";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { fromDay, toDay } from "@/modules/platform/dates";
import { tenantSwitches } from "@/modules/platform/features/service";
import { withTenant, type Tx } from "@/server/db";
import { COST_FIELDS, LICENCE_FIELDS, type LicenceInput } from "./fields";
import { hasEnded } from "./rules";

/**
 * Software licences: what was bought for an application and who uses it (US-307, US-308).
 * Reading is in `queries.ts`.
 *
 * Callers must have checked `asset:manage`. Changes lock the tenant row, as employee
 * changes do, so a licence cannot go to somebody who is being marked as left.
 * More people than seats is allowed and shown: the register must be able to say that
 * more is used than was bought. Licence keys are secrets and have no field here.
 */

export type LicenceError =
  | "feature_off"
  | "not_found"
  | "name_taken"
  | "application_not_found"
  | "employee_not_found"
  | "employee_left"
  | "already_has_it"
  | "ended"
  | "nobody_to_add";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: LicenceError };

class Refused extends Error {
  constructor(readonly code: LicenceError) {
    super(code);
  }
}

type Switches = Awaited<ReturnType<typeof tenantSwitches>>;

/** Run a change under the tenant lock; expected problems become typed results. */
async function change<T>(
  tenantId: string,
  needs: "assets.licences" | "assets.licence_people",
  work: (tx: Tx, on: Switches) => Promise<T>,
): Promise<Result<T>> {
  try {
    return await withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
      const on = await tenantSwitches(tx, tenantId);
      if (!on.has(needs)) throw new Refused("feature_off");
      return { ok: true, ...(await work(tx, on)) };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code };
    throw err;
  }
}

const event = (
  tenantId: string,
  licenceId: string,
  what: string,
  actor: Actor,
  metadata: object,
) => ({
  action: `licence.${what}`,
  tenantId,
  actorUserId: actor.actorUserId,
  entityType: "Licence",
  entityId: licenceId,
  metadata: metadata as Prisma.InputJsonObject,
  ipAddress: actor.ipAddress,
});

// ─────────────────────────────────────────────────────────────
// Recording (US-307)
// ─────────────────────────────────────────────────────────────

/** A stored row as the values the form uses, so changes can be compared and audited. */
export const asInput = (row: Licence): LicenceInput => ({
  applicationId: row.applicationId,
  name: row.name,
  type: row.type,
  seats: row.seats,
  startDate: row.startDate && toDay(row.startDate),
  endDate: row.endDate && toDay(row.endDate),
  notes: row.notes,
  supplier: row.supplier,
  orderNumber: row.orderNumber,
  cost: row.cost && row.cost.toFixed(2),
  currency: row.currency,
});

/** Only known fields are written and audited, whatever else the caller passed. */
function clean(input: LicenceInput): LicenceInput {
  const v = Object.fromEntries(
    LICENCE_FIELDS.map((k) => [k, input[k] ?? null]),
  ) as unknown as LicenceInput;
  if (v.cost !== null) v.cost = new Prisma.Decimal(v.cost).toFixed(2);
  return v;
}

const toData = (v: LicenceInput) => ({
  ...v,
  startDate: v.startDate && fromDay(v.startDate),
  endDate: v.endDate && fromDay(v.endDate),
});

/** Without the purchase option, what is stored stays as it is. */
const keepCosts = (v: LicenceInput, before: LicenceInput | null): LicenceInput => ({
  ...v,
  ...Object.fromEntries(COST_FIELDS.map((k) => [k, before?.[k] ?? null])),
});

async function check(tx: Tx, tenantId: string, v: LicenceInput, selfId: string | null) {
  if (!(await tx.application.count({ where: { tenantId, id: v.applicationId } })))
    throw new Refused("application_not_found");
  const same = await tx.licence.count({
    where: {
      tenantId,
      applicationId: v.applicationId,
      name: { equals: v.name, mode: "insensitive" },
      ...(selfId ? { id: { not: selfId } } : {}),
    },
  });
  if (same > 0) throw new Refused("name_taken");
}

export async function createLicence(
  tenantId: string,
  input: LicenceInput,
  actor: Actor,
): Promise<Result<{ id: string }>> {
  return change(tenantId, "assets.licences", async (tx, on) => {
    const v = on.has("assets.purchases") ? clean(input) : keepCosts(clean(input), null);
    await check(tx, tenantId, v, null);
    const { id } = await tx.licence.create({
      data: { tenantId, ...toData(v) },
      select: { id: true },
    });
    await writeAudit(event(tenantId, id, "created", actor, { after: v }), tx);
    return { id };
  });
}

export async function updateLicence(
  tenantId: string,
  id: string,
  input: LicenceInput,
  actor: Actor,
): Promise<Result<{ changed: boolean }>> {
  return change(tenantId, "assets.licences", async (tx, on) => {
    const row = await tx.licence.findFirst({ where: { tenantId, id } });
    if (!row) throw new Refused("not_found");
    const before = asInput(row);
    const v = on.has("assets.purchases") ? clean(input) : keepCosts(clean(input), before);
    const changed = LICENCE_FIELDS.filter((k) => before[k] !== v[k]);
    if (changed.length === 0) return { changed: false };
    await check(tx, tenantId, v, id);
    await tx.licence.update({ where: { id }, data: toData(v) });
    const side = (from: LicenceInput) => Object.fromEntries(changed.map((k) => [k, from[k]]));
    await writeAudit(
      event(tenantId, id, "updated", actor, { before: side(before), after: side(v) }),
      tx,
    );
    return { changed: true };
  });
}

// ─────────────────────────────────────────────────────────────
// Who uses it (US-308)
// ─────────────────────────────────────────────────────────────

/**
 * Current employees who have access to the application but no licence for it that is
 * still valid. Empty when the organisation does not record access.
 */
export async function withoutLicence(
  tx: Tx,
  on: Switches,
  tenantId: string,
  applicationId: string,
  today: string,
) {
  if (!on.has("access_requests") || !on.has("assets.licence_people")) return [];
  return tx.employee.findMany({
    where: {
      tenantId,
      status: { not: "EXITED" },
      accessRequests: { some: { applicationId, provisioning: "PROVIDED" } },
      licences: {
        none: {
          removedAt: null,
          licence: {
            applicationId,
            OR: [{ endDate: null }, { endDate: { gte: fromDay(today) } }],
          },
        },
      },
    },
    select: { id: true, firstName: true, lastName: true },
    orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
  });
}

const usedBy = (tx: Tx, tenantId: string, licenceId: string) =>
  tx.licenceAssignment.count({ where: { tenantId, licenceId, removedAt: null } });

/** Give a licence to one employee, or to everybody `withoutLicence`. */
export async function giveLicence(
  tenantId: string,
  input: { licenceId: string; to: { employeeId: string } | "everybody_with_access" },
  actor: Actor,
  now = new Date(),
): Promise<Result<{ added: number }>> {
  const { licenceId, to } = input;
  return change(tenantId, "assets.licence_people", async (tx, on) => {
    const licence = await tx.licence.findFirst({ where: { tenantId, id: licenceId } });
    if (!licence) throw new Refused("not_found");
    const today = toDay(now);
    if (hasEnded(licence.endDate && toDay(licence.endDate), today)) throw new Refused("ended");

    let people: { id: string; firstName: string; lastName: string }[];
    if (to === "everybody_with_access") {
      people = await withoutLicence(tx, on, tenantId, licence.applicationId, today);
      if (people.length === 0) throw new Refused("nobody_to_add");
    } else {
      const employee = await tx.employee.findFirst({
        where: { tenantId, id: to.employeeId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          status: true,
          licences: { where: { licenceId, removedAt: null }, select: { id: true } },
        },
      });
      if (!employee) throw new Refused("employee_not_found");
      if (employee.status === "EXITED") throw new Refused("employee_left");
      if (employee.licences.length > 0) throw new Refused("already_has_it");
      people = [employee];
    }

    const before = await usedBy(tx, tenantId, licenceId);
    await tx.licenceAssignment.createMany({
      data: people.map((e) => ({
        tenantId,
        licenceId,
        employeeId: e.id,
        givenAt: now,
        givenById: actor.actorUserId,
      })),
    });
    await writeAudit(
      event(tenantId, licenceId, "people.updated", actor, {
        before: { people: before },
        after: { people: before + people.length },
        note:
          to === "everybody_with_access"
            ? `Given to everybody with access who had no licence (${people.length}).`
            : `Given to ${people[0].firstName} ${people[0].lastName}.`,
        employeeIds: people.map((e) => e.id),
      }),
      tx,
    );
    return { added: people.length };
  });
}

/** Record that somebody no longer uses it, which frees the seat. */
export async function takeLicence(
  tenantId: string,
  input: { licenceId: string; assignmentId: string },
  actor: Actor,
  now = new Date(),
): Promise<Result> {
  const { licenceId, assignmentId } = input;
  return change(tenantId, "assets.licence_people", async (tx) => {
    const held = await tx.licenceAssignment.findFirst({
      where: { tenantId, id: assignmentId, licenceId, removedAt: null },
      include: { employee: { select: { id: true, firstName: true, lastName: true } } },
    });
    if (!held) throw new Refused("not_found");
    const before = await usedBy(tx, tenantId, licenceId);
    await tx.licenceAssignment.update({
      where: { id: assignmentId },
      data: { removedAt: now, removedById: actor.actorUserId },
    });
    await writeAudit(
      event(tenantId, licenceId, "people.updated", actor, {
        before: { people: before },
        after: { people: before - 1 },
        note: `Taken from ${held.employee.firstName} ${held.employee.lastName}.`,
        employeeIds: [held.employee.id],
      }),
      tx,
    );
    return {};
  });
}
