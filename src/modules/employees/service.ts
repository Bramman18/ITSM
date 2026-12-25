import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { withTenant } from "@/server/db";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { entityHistory, withoutFields } from "@/modules/platform/audit/query";
import { tenantSwitches } from "@/modules/platform/features/service";
import { closeForLeaver } from "@/modules/access-requests/service";
import { employeeJoined, employeeLeft, employeeReturned } from "@/modules/checklists/service";

/**
 * Employee records (US-201 to US-205).
 *
 * Employees are the organisation's staff records, separate from sign-in accounts.
 * Callers must have checked `employee:read` / `employee:manage`. Every change runs in
 * a transaction that locks the tenant row, so two administrators cannot create a
 * reporting loop or exit a manager while someone adds a report to them.
 * With the option `employees.reporting_lines` off (US-123), managers are neither shown
 * nor changed, and their rules do not apply; stored managers are kept.
 * The database backs the main rules up with CHECK constraints (migration `employees`).
 */

type Tx = Prisma.TransactionClient;

export const EMPLOYMENT_TYPES = ["FULL_TIME", "PART_TIME", "CONTRACTOR", "INTERN"] as const;
export const EMPLOYEE_STATUSES = ["ACTIVE", "ON_LEAVE", "EXITED"] as const;
export type EmploymentType = (typeof EMPLOYMENT_TYPES)[number];
export type EmployeeStatus = (typeof EMPLOYEE_STATUSES)[number];

export const EMPLOYEE_PAGE_SIZE = 50;

/** Every field an administrator can set. Dates are "YYYY-MM-DD"; empty optional fields are null. */
export interface EmployeeInput {
  employeeNumber: string;
  firstName: string;
  lastName: string;
  workEmail: string | null;
  jobTitle: string | null;
  employmentType: EmploymentType;
  status: EmployeeStatus;
  startDate: string;
  exitDate: string | null;
  departmentId: string | null;
  locationId: string | null;
  managerId: string | null;
}

const FIELDS = [
  "employeeNumber",
  "firstName",
  "lastName",
  "workEmail",
  "jobTitle",
  "employmentType",
  "status",
  "startDate",
  "exitDate",
  "departmentId",
  "locationId",
  "managerId",
] as const satisfies readonly (keyof EmployeeInput)[];

export type EmployeeError =
  | "not_found"
  | "no_organisation"
  | "number_taken"
  | "email_taken"
  | "department_not_found"
  | "location_not_found"
  | "manager_not_found"
  | "manager_exited"
  | "self_manager"
  | "cycle"
  | "has_reports"
  | "owns_applications"
  | "exit_date_required"
  | "exit_date_not_allowed"
  | "exit_before_start";

export type EmployeeResult<T> =
  | ({ ok: true } & T)
  | {
      ok: false;
      error: EmployeeError;
      /** for has_reports and owns_applications */ count?: number;
    };

class Refused extends Error {
  constructor(
    readonly code: EmployeeError,
    readonly count?: number,
  ) {
    super(code);
  }
}

const day = (d: Date | null) => (d ? d.toISOString().slice(0, 10) : null);
const toDate = (s: string | null) => (s ? new Date(`${s}T00:00:00Z`) : null);

/** A stored row as the same strings the form uses, so changes can be compared and audited. */
function asInput(
  row: {
    [K in Exclude<keyof EmployeeInput, "startDate" | "exitDate">]: EmployeeInput[K];
  } & { startDate: Date; exitDate: Date | null },
): EmployeeInput {
  const out = Object.fromEntries(FIELDS.map((k) => [k, row[k] ?? null])) as Record<string, unknown>;
  out.startDate = day(row.startDate);
  out.exitDate = day(row.exitDate);
  return out as unknown as EmployeeInput;
}

/** Only the fields that differ, as {before, after}; null when nothing changed. */
function diff(before: EmployeeInput, after: EmployeeInput) {
  const keys = FIELDS.filter((k) => before[k] !== after[k]);
  if (keys.length === 0) return null;
  return {
    before: Object.fromEntries(keys.map((k) => [k, before[k]])),
    after: Object.fromEntries(keys.map((k) => [k, after[k]])),
  };
}

function clean(input: EmployeeInput): EmployeeInput {
  // Only known fields are written and audited, whatever else the caller passed.
  const v = Object.fromEntries(
    FIELDS.map((k) => [k, input[k] ?? null]),
  ) as unknown as EmployeeInput;
  v.workEmail = v.workEmail ? v.workEmail.toLowerCase() : null;
  return v;
}

/** Status and dates must agree (US-203 criterion 1). */
function checkDates(v: EmployeeInput) {
  if (v.status === "EXITED" && !v.exitDate) throw new Refused("exit_date_required");
  if (v.status !== "EXITED" && v.exitDate) throw new Refused("exit_date_not_allowed");
  if (v.exitDate && v.exitDate < v.startDate) throw new Refused("exit_before_start");
}

async function lockTenant(tx: Tx, tenantId: string) {
  await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
}

/** Checks everything the record points to belongs to this tenant (US-201 criterion 3). */
async function checkReferences(
  tx: Tx,
  tenantId: string,
  v: EmployeeInput,
  selfId: string | null,
  before: EmployeeInput | null,
) {
  if (v.departmentId) {
    const found = await tx.department.count({ where: { tenantId, id: v.departmentId } });
    if (!found) throw new Refused("department_not_found");
  }
  if (v.locationId) {
    const found = await tx.location.count({ where: { tenantId, id: v.locationId } });
    if (!found) throw new Refused("location_not_found");
  }
  if (v.managerId) {
    if (v.managerId === selfId) throw new Refused("self_manager");
    const manager = await tx.employee.findFirst({
      where: { tenantId, id: v.managerId },
      select: { status: true },
    });
    if (!manager) throw new Refused("manager_not_found");
    // A record of someone who has left keeps the manager it had, even if they left too.
    const keepsOldManager = v.status === "EXITED" && before?.managerId === v.managerId;
    if (manager.status === "EXITED" && !keepsOldManager) throw new Refused("manager_exited");
    // Walk up from the new manager: reaching this employee would close a loop (US-204).
    if (selfId) {
      let next: string | null = v.managerId;
      for (let hops = 0; next && hops < 10_000; hops++) {
        if (next === selfId) throw new Refused("cycle");
        const up: { managerId: string | null } | null = await tx.employee.findFirst({
          where: { tenantId, id: next },
          select: { managerId: true },
        });
        next = up?.managerId ?? null;
      }
    }
  }
}

async function checkUnique(tx: Tx, tenantId: string, v: EmployeeInput, selfId: string | null) {
  const others = selfId ? { id: { not: selfId } } : {};
  const sameNumber = await tx.employee.count({
    where: {
      tenantId,
      ...others,
      employeeNumber: { equals: v.employeeNumber, mode: "insensitive" },
    },
  });
  if (sameNumber) throw new Refused("number_taken");
  if (v.workEmail) {
    const sameEmail = await tx.employee.count({
      where: { tenantId, ...others, workEmail: v.workEmail },
    });
    if (sameEmail) throw new Refused("email_taken");
  }
}

const isUniqueViolation = (err: unknown) =>
  err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";

async function guard<T>(work: () => Promise<EmployeeResult<T>>): Promise<EmployeeResult<T>> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code, count: err.count };
    // Both unique keys are checked first under the tenant lock; this is a last resort.
    if (isUniqueViolation(err)) return { ok: false, error: "number_taken" };
    throw err;
  }
}

function toData(v: EmployeeInput) {
  return { ...v, startDate: toDate(v.startDate)!, exitDate: toDate(v.exitDate) };
}

// ─────────────────────────────────────────────────────────────
// Changes (US-201, US-203, US-204)
// ─────────────────────────────────────────────────────────────

export async function createEmployee(
  tenantId: string,
  input: EmployeeInput,
  actor: Actor,
  options: { startChecklist?: boolean } = {},
): Promise<EmployeeResult<{ id: string }>> {
  const v = clean(input);
  return guard<{ id: string }>(async () => {
    checkDates(v);
    // A new employee has no reports, so they can start as exited (e.g. back-filled records).
    return withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const org = await tx.organisation.findFirst({
        where: { tenantId },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (!org) throw new Refused("no_organisation");
      const features = await tenantSwitches(tx, tenantId);
      if (!features.has("employees.reporting_lines")) v.managerId = null;
      await checkReferences(tx, tenantId, v, null, null);
      await checkUnique(tx, tenantId, v, null);
      const created = await tx.employee.create({
        data: { tenantId, organisationId: org.id, ...toData(v) },
        select: { id: true },
      });
      await writeAudit(
        {
          action: "employee.created",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Employee",
          entityId: created.id,
          metadata: { after: { ...v } },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      if (options.startChecklist && v.status !== "EXITED")
        await employeeJoined(tx, tenantId, created.id, v.startDate, actor);
      return { ok: true, id: created.id } as const;
    });
  });
}

export async function updateEmployee(
  tenantId: string,
  id: string,
  input: EmployeeInput,
  actor: Actor,
): Promise<EmployeeResult<{ changed: boolean; moved: boolean }>> {
  const v = clean(input);
  return guard<{ changed: boolean; moved: boolean }>(async () => {
    checkDates(v);
    return withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const row = await tx.employee.findFirst({ where: { tenantId, id } });
      if (!row) throw new Refused("not_found");
      const before = asInput(row);
      const features = await tenantSwitches(tx, tenantId);
      const reportingLines = features.has("employees.reporting_lines");
      if (!reportingLines) v.managerId = before.managerId;
      const changes = diff(before, v);
      if (!changes) return { ok: true, changed: false, moved: false } as const;

      // An unseen, unchanged manager is not checked: nobody could correct it.
      const checked = reportingLines ? v : { ...v, managerId: null };
      await checkReferences(tx, tenantId, checked, id, before);
      await checkUnique(tx, tenantId, v, id);
      if (v.status === "EXITED" && before.status !== "EXITED") {
        // Reports must move to another manager first (US-203 criterion 2).
        const reports = reportingLines
          ? await tx.employee.count({
              where: { tenantId, managerId: id, status: { not: "EXITED" } },
            })
          : 0;
        if (reports > 0) throw new Refused("has_reports", reports);
        // So must the applications they are responsible for (US-208 criterion 3).
        const owned = features.has("applications.owners")
          ? await tx.application.count({
              where: { tenantId, status: "ACTIVE", OR: [{ ownerId: id }, { backupOwnerId: id }] },
            })
          : 0;
        if (owned > 0) throw new Refused("owns_applications", owned);
        await closeForLeaver(tx, tenantId, id, actor);
      }

      await tx.employee.update({ where: { id }, data: toData(v) });
      await writeAudit(
        {
          action: "employee.updated",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Employee",
          entityId: id,
          metadata: changes,
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      if (v.status === "EXITED" && before.status !== "EXITED")
        await employeeLeft(tx, tenantId, id, v.exitDate!, actor);
      if (v.status !== "EXITED" && before.status === "EXITED")
        await employeeReturned(tx, tenantId, id, actor);
      // Perhaps a new job rather than a correction; the page then offers a checklist.
      const moved =
        v.status !== "EXITED" &&
        before.status !== "EXITED" &&
        (["jobTitle", "departmentId", "managerId"] as const).some(
          (k) => before[k] && before[k] !== v[k],
        );
      return { ok: true, changed: true, moved } as const;
    });
  });
}

// ─────────────────────────────────────────────────────────────
// Reading (US-202)
// ─────────────────────────────────────────────────────────────

export interface EmployeeFilters {
  /** Words matched against name, employee ID, work email and job title. */
  q?: string;
  /** A status, or "all"; by default exited employees are hidden. */
  status?: EmployeeStatus | "all";
  departmentId?: string;
  page?: number;
}

const personName = { select: { id: true, firstName: true, lastName: true } } as const;

export async function listEmployees(tenantId: string, filters: EmployeeFilters = {}) {
  const words = (filters.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const where: Prisma.EmployeeWhereInput = {
    tenantId,
    ...(filters.status === "all"
      ? {}
      : filters.status
        ? { status: filters.status }
        : { status: { not: "EXITED" } }),
    ...(filters.departmentId ? { departmentId: filters.departmentId } : {}),
    // Every word must match one of the fields, so "nina pat" finds Nina Patel.
    AND: words.map((w) => ({
      OR: (["firstName", "lastName", "employeeNumber", "workEmail", "jobTitle"] as const).map(
        (field) => ({ [field]: { contains: w, mode: "insensitive" } }),
      ),
    })),
  };
  const page = Math.max(1, Math.min(filters.page ?? 1, 1000));

  const [total, rows, features] = await withTenant(tenantId, (tx) =>
    Promise.all([
      tx.employee.count({ where }),
      tx.employee.findMany({
        where,
        include: { department: { select: { name: true } }, manager: personName },
        orderBy: [{ lastName: "asc" }, { firstName: "asc" }, { employeeNumber: "asc" }],
        skip: (page - 1) * EMPLOYEE_PAGE_SIZE,
        take: EMPLOYEE_PAGE_SIZE,
      }),
      tenantSwitches(tx, tenantId),
    ]),
  );
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / EMPLOYEE_PAGE_SIZE)),
    employees: rows.map((e) => ({
      id: e.id,
      employeeNumber: e.employeeNumber,
      name: `${e.firstName} ${e.lastName}`,
      jobTitle: e.jobTitle,
      status: e.status,
      department: e.department?.name ?? null,
      manager:
        e.manager && features.has("employees.reporting_lines")
          ? { id: e.manager.id, name: fullName(e.manager) }
          : null,
    })),
  };
}

export async function getEmployee(tenantId: string, id: string) {
  const { e, features } = await withTenant(tenantId, async (tx) => ({
    features: await tenantSwitches(tx, tenantId),
    e: await tx.employee.findFirst({
      where: { tenantId, id },
      include: {
        department: { select: { id: true, name: true } },
        location: { select: { id: true, name: true } },
        manager: personName,
        reports: {
          ...personName,
          where: { status: { not: "EXITED" } },
          orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
        },
      },
    }),
  }));
  if (!e) return null;
  const reportingLines = features.has("employees.reporting_lines");
  const history = await entityHistory(tenantId, "Employee", e.id);
  if (!reportingLines) {
    e.managerId = null;
    e.manager = null;
    e.reports = [];
  }
  return {
    id: e.id,
    ...asInput(e),
    name: fullName(e),
    department: e.department,
    location: e.location,
    manager: e.manager ? { id: e.manager.id, name: fullName(e.manager) } : null,
    reports: e.reports.map((r) => ({ id: r.id, name: fullName(r) })),
    history: reportingLines ? history : withoutFields(history, ["managerId"]),
  };
}

/**
 * Everyone who can be chosen as a manager or application owner: not exited. `keepIds` are
 * always included, so a form can show a current value who has since left.
 */
export async function employeeOptions(tenantId: string, keepIds: (string | null)[] = []) {
  const keep = keepIds.filter((id): id is string => id !== null);
  const rows = await withTenant(tenantId, (tx) =>
    tx.employee.findMany({
      where: { tenantId, OR: [{ status: { not: "EXITED" } }, { id: { in: keep } }] },
      select: { id: true, firstName: true, lastName: true, employeeNumber: true, status: true },
      orderBy: [{ lastName: "asc" }, { firstName: "asc" }],
      take: 2000,
    }),
  );
  return rows.map((r) => ({
    value: r.id,
    label: `${fullName(r)} (${r.employeeNumber}${r.status === "EXITED" ? ", left" : ""})`,
  }));
}

/** Names for ids that appear in the history (managers, departments, locations). */
export async function employeeNames(tenantId: string, ids: string[]) {
  if (ids.length === 0) return new Map<string, string>();
  const rows = await withTenant(tenantId, (tx) =>
    tx.employee.findMany({ where: { tenantId, id: { in: ids } }, ...personName }),
  );
  return new Map(rows.map((r) => [r.id, fullName(r)]));
}

function fullName(e: { firstName: string; lastName: string }) {
  return `${e.firstName} ${e.lastName}`;
}
