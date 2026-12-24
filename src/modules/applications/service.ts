import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { withTenant } from "@/server/db";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { entityHistory, withoutFields } from "@/modules/platform/audit/query";
import { tenantSwitches } from "@/modules/platform/features/service";

/**
 * The application catalogue and its owners (US-206 to US-208).
 *
 * Callers must have checked `application:read` / `application:manage`. Changes lock the
 * tenant row, as employee changes do, so an employee cannot be marked as left while
 * someone else makes them an owner. With the option `applications.owners` off (US-123),
 * owners are neither shown nor changed, and stored owners are kept. The database backs the main rules up with CHECK
 * constraints (migration `applications`).
 */

type Tx = Prisma.TransactionClient;

export const APPLICATION_CATEGORIES = [
  "PRODUCTIVITY",
  "BUSINESS",
  "FINANCE_HR",
  "DEVELOPMENT",
  "INFRASTRUCTURE",
  "SECURITY",
  "OTHER",
] as const;
export const APPLICATION_CRITICALITIES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export const APPLICATION_STATUSES = ["ACTIVE", "RETIRED"] as const;
export type ApplicationCategory = (typeof APPLICATION_CATEGORIES)[number];
export type ApplicationCriticality = (typeof APPLICATION_CRITICALITIES)[number];
export type ApplicationStatus = (typeof APPLICATION_STATUSES)[number];

export const APPLICATION_PAGE_SIZE = 50;

/** Every field an administrator can set; empty optional fields are null. */
export interface ApplicationInput {
  name: string;
  description: string | null;
  category: ApplicationCategory;
  vendor: string | null;
  url: string | null;
  criticality: ApplicationCriticality;
  status: ApplicationStatus;
  ownerId: string | null;
  backupOwnerId: string | null;
}

const FIELDS = [
  "name",
  "description",
  "category",
  "vendor",
  "url",
  "criticality",
  "status",
  "ownerId",
  "backupOwnerId",
] as const satisfies readonly (keyof ApplicationInput)[];

export type ApplicationError =
  | "not_found"
  | "no_organisation"
  | "name_taken"
  | "invalid_url"
  | "owner_not_found"
  | "owner_exited"
  | "backup_not_found"
  | "backup_exited"
  | "backup_needs_owner"
  | "same_owner";

export type ApplicationResult<T> = ({ ok: true } & T) | { ok: false; error: ApplicationError };

class Refused extends Error {
  constructor(readonly code: ApplicationError) {
    super(code);
  }
}

/** Only known fields are written and audited, whatever else the caller passed. */
function pick(row: ApplicationInput): ApplicationInput {
  return Object.fromEntries(FIELDS.map((k) => [k, row[k] ?? null])) as unknown as ApplicationInput;
}

/** Only web addresses: the catalogue shows this as a link, so `javascript:` must never get in. */
export function isWebAddress(url: string): boolean {
  return /^https?:\/\//i.test(url) && URL.canParse(url);
}

function checkUrl(v: ApplicationInput) {
  if (v.url && !isWebAddress(v.url)) throw new Refused("invalid_url");
}

async function ownersOn(tx: Tx, tenantId: string) {
  return (await tenantSwitches(tx, tenantId)).has("applications.owners");
}

async function lockTenant(tx: Tx, tenantId: string) {
  await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
}

/**
 * Owners must be employees of this tenant. Someone who has left may only stay on a
 * retired application that already named them (US-208 criterion 2).
 */
async function checkOwners(
  tx: Tx,
  tenantId: string,
  v: ApplicationInput,
  before: ApplicationInput | null,
) {
  if (v.backupOwnerId && !v.ownerId) throw new Refused("backup_needs_owner");
  if (v.backupOwnerId && v.backupOwnerId === v.ownerId) throw new Refused("same_owner");
  for (const [field, missing, exited] of [
    ["ownerId", "owner_not_found", "owner_exited"],
    ["backupOwnerId", "backup_not_found", "backup_exited"],
  ] as const) {
    const id = v[field];
    if (!id) continue;
    const employee = await tx.employee.findFirst({
      where: { tenantId, id },
      select: { status: true },
    });
    if (!employee) throw new Refused(missing);
    const keepsOldName = v.status === "RETIRED" && before?.[field] === id;
    if (employee.status === "EXITED" && !keepsOldName) throw new Refused(exited);
  }
}

async function checkNameFree(tx: Tx, tenantId: string, name: string, selfId: string | null) {
  const taken = await tx.application.count({
    where: {
      tenantId,
      ...(selfId ? { id: { not: selfId } } : {}),
      name: { equals: name, mode: "insensitive" },
    },
  });
  if (taken) throw new Refused("name_taken");
}

async function guard<T>(work: () => Promise<ApplicationResult<T>>): Promise<ApplicationResult<T>> {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code };
    // The name is checked first under the tenant lock; this is a last resort.
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002")
      return { ok: false, error: "name_taken" };
    throw err;
  }
}

// ─────────────────────────────────────────────────────────────
// Changes (US-206, US-208)
// ─────────────────────────────────────────────────────────────

export async function createApplication(
  tenantId: string,
  input: ApplicationInput,
  actor: Actor,
): Promise<ApplicationResult<{ id: string }>> {
  const v = pick(input);
  return guard<{ id: string }>(async () => {
    checkUrl(v);
    return withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const org = await tx.organisation.findFirst({
        where: { tenantId },
        orderBy: { createdAt: "asc" },
        select: { id: true },
      });
      if (!org) throw new Refused("no_organisation");
      if (await ownersOn(tx, tenantId)) await checkOwners(tx, tenantId, v, null);
      else v.ownerId = v.backupOwnerId = null;
      await checkNameFree(tx, tenantId, v.name, null);
      const { id } = await tx.application.create({
        data: { tenantId, organisationId: org.id, ...v },
        select: { id: true },
      });
      await writeAudit(
        {
          action: "application.created",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Application",
          entityId: id,
          metadata: { after: { ...v } },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true, id } as const;
    });
  });
}

export async function updateApplication(
  tenantId: string,
  id: string,
  input: ApplicationInput,
  actor: Actor,
): Promise<ApplicationResult<{ changed: boolean }>> {
  const v = pick(input);
  return guard<{ changed: boolean }>(async () => {
    checkUrl(v);
    return withTenant(tenantId, async (tx) => {
      await lockTenant(tx, tenantId);
      const row = await tx.application.findFirst({ where: { tenantId, id } });
      if (!row) throw new Refused("not_found");
      const before = pick(row);
      const owners = await ownersOn(tx, tenantId);
      if (!owners)
        Object.assign(v, { ownerId: before.ownerId, backupOwnerId: before.backupOwnerId });
      const changed = FIELDS.filter((k) => before[k] !== v[k]);
      if (changed.length === 0) return { ok: true, changed: false } as const;

      if (owners) await checkOwners(tx, tenantId, v, before);
      await checkNameFree(tx, tenantId, v.name, id);
      await tx.application.update({ where: { id }, data: v });
      await writeAudit(
        {
          action: "application.updated",
          tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Application",
          entityId: id,
          metadata: {
            before: Object.fromEntries(changed.map((k) => [k, before[k]])),
            after: Object.fromEntries(changed.map((k) => [k, v[k]])),
          },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      return { ok: true, changed: true } as const;
    });
  });
}

// ─────────────────────────────────────────────────────────────
// Reading (US-207)
// ─────────────────────────────────────────────────────────────

export interface ApplicationFilters {
  /** Words matched against name, vendor and description. */
  q?: string;
  /** A status, or "all"; by default retired applications are hidden. */
  status?: ApplicationStatus | "all";
  category?: ApplicationCategory;
  /** Only applications nobody is responsible for. */
  noOwner?: boolean;
  page?: number;
}

const person = { select: { id: true, firstName: true, lastName: true } } as const;
const named = (e: { id: string; firstName: string; lastName: string } | null) =>
  e ? { id: e.id, name: `${e.firstName} ${e.lastName}` } : null;

export async function listApplications(tenantId: string, filters: ApplicationFilters = {}) {
  const words = (filters.q ?? "").trim().split(/\s+/).filter(Boolean).slice(0, 5);
  const where = (owners: boolean): Prisma.ApplicationWhereInput => ({
    tenantId,
    ...(filters.status === "all" ? {} : { status: filters.status ?? "ACTIVE" }),
    ...(filters.category ? { category: filters.category } : {}),
    ...(filters.noOwner && owners ? { ownerId: null } : {}),
    // Every word must match one of the fields.
    AND: words.map((w) => ({
      OR: (["name", "vendor", "description"] as const).map((field) => ({
        [field]: { contains: w, mode: "insensitive" },
      })),
    })),
  });
  const page = Math.max(1, Math.min(filters.page ?? 1, 1000));

  const { total, rows, owners } = await withTenant(tenantId, async (tx) => {
    const owners = await ownersOn(tx, tenantId);
    const [total, rows] = await Promise.all([
      tx.application.count({ where: where(owners) }),
      tx.application.findMany({
        where: where(owners),
        include: { owner: person },
        orderBy: { name: "asc" },
        skip: (page - 1) * APPLICATION_PAGE_SIZE,
        take: APPLICATION_PAGE_SIZE,
      }),
    ]);
    return { total, rows, owners };
  });
  return {
    total,
    page,
    pages: Math.max(1, Math.ceil(total / APPLICATION_PAGE_SIZE)),
    applications: rows.map((a) => ({
      id: a.id,
      name: a.name,
      vendor: a.vendor,
      category: a.category,
      criticality: a.criticality,
      status: a.status,
      owner: owners ? named(a.owner) : null,
    })),
  };
}

export async function getApplication(tenantId: string, id: string) {
  const { a, owners } = await withTenant(tenantId, async (tx) => ({
    owners: await ownersOn(tx, tenantId),
    a: await tx.application.findFirst({
      where: { tenantId, id },
      include: { owner: person, backupOwner: person },
    }),
  }));
  if (!a) return null;
  if (!owners)
    Object.assign(a, { ownerId: null, backupOwnerId: null, owner: null, backupOwner: null });
  return { id: a.id, ...pick(a), owner: named(a.owner), backupOwner: named(a.backupOwner) };
}

/** Change history; show it only with `application:manage` or `audit:read` (US-206). */
export async function applicationHistory(tenantId: string, id: string) {
  const [history, on] = await Promise.all([
    entityHistory(tenantId, "Application", id),
    withTenant(tenantId, (tx) => tenantSwitches(tx, tenantId)),
  ]);
  const hidden = [
    ...(on.has("applications.owners") ? [] : ["ownerId", "backupOwnerId"]),
    ...(on.has("access_requests") ? [] : ["requestable"]),
    ...(on.has("access_requests.manager_approval") ? [] : ["managerApproval"]),
    ...(on.has("access_requests.owner_approval") ? [] : ["ownerApproval"]),
  ];
  return hidden.length === 0 ? history : withoutFields(history, hidden);
}

/** Active applications an employee owns or backs up, for the employee page (US-208). */
export async function applicationsOwnedBy(tenantId: string, employeeId: string) {
  const rows = await withTenant(tenantId, (tx) =>
    tx.application.findMany({
      where: {
        tenantId,
        status: "ACTIVE",
        OR: [{ ownerId: employeeId }, { backupOwnerId: employeeId }],
      },
      select: { id: true, name: true, ownerId: true },
      orderBy: { name: "asc" },
    }),
  );
  return rows.map((a) => ({ id: a.id, name: a.name, backup: a.ownerId !== employeeId }));
}
