import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { withTenant } from "@/server/db";

/**
 * Read side of the audit log (US-115). Every query is limited to one tenant; the
 * application has no way to change or delete audit events.
 */

export const AUDIT_PAGE_SIZE = 50;
/** Deep paging gets slow and is never needed for investigations; narrow the filters instead. */
export const AUDIT_MAX_PAGE = 200;

/** Stands for "no actor" (system actions and people who were not signed in). */
export const SYSTEM_ACTOR = "system";

export interface AuditFilters {
  /** First day included, as a UTC date (yyyy-mm-dd). */
  from?: string;
  /** Last day included, as a UTC date (yyyy-mm-dd). */
  to?: string;
  /** A user id, or SYSTEM_ACTOR. */
  actor?: string;
  /** An exact action ("user.invited") or a whole area ("user.*"). */
  action?: string;
  entityType?: string;
  entityId?: string;
}

function dayStart(day: string): Date {
  return new Date(`${day}T00:00:00.000Z`);
}

function nextDayStart(day: string): Date {
  const d = dayStart(day);
  d.setUTCDate(d.getUTCDate() + 1);
  return d;
}

function where(tenantId: string, f: AuditFilters): Prisma.AuditEventWhereInput {
  const createdAt: Prisma.DateTimeFilter = {};
  if (f.from) createdAt.gte = dayStart(f.from);
  if (f.to) createdAt.lt = nextDayStart(f.to);
  return {
    tenantId,
    ...(f.from || f.to ? { createdAt } : {}),
    ...(f.actor ? { actorUserId: f.actor === SYSTEM_ACTOR ? null : f.actor } : {}),
    ...(f.action
      ? f.action.endsWith(".*")
        ? { action: { startsWith: f.action.slice(0, -1) } }
        : { action: f.action }
      : {}),
    ...(f.entityType ? { entityType: f.entityType } : {}),
    ...(f.entityId ? { entityId: f.entityId } : {}),
  };
}

export async function searchAuditEvents(tenantId: string, filters: AuditFilters, page = 1) {
  const current = Math.min(Math.max(1, Math.trunc(page)), AUDIT_MAX_PAGE);
  const rows = await withTenant(tenantId, (tx) =>
    tx.auditEvent.findMany({
      where: where(tenantId, filters),
      include: { actor: { select: { email: true, displayName: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (current - 1) * AUDIT_PAGE_SIZE,
      // One extra row tells us whether there is an older page.
      take: AUDIT_PAGE_SIZE + 1,
    }),
  );
  return {
    page: current,
    hasOlder: rows.length > AUDIT_PAGE_SIZE && current < AUDIT_MAX_PAGE,
    events: rows.slice(0, AUDIT_PAGE_SIZE).map((e) => ({
      id: e.id,
      at: e.createdAt,
      action: e.action,
      actor: e.actor ? { email: e.actor.email, name: e.actor.displayName } : null,
      entityType: e.entityType,
      entityId: e.entityId,
      metadata: (e.metadata ?? {}) as Record<string, unknown>,
      ipAddress: e.ipAddress,
    })),
  };
}

export type AuditEventView = Awaited<ReturnType<typeof searchAuditEvents>>["events"][number];

/** Values for the filter lists, taken from what this tenant's log actually contains. */
export async function auditFilterOptions(tenantId: string) {
  const { actions, entityTypes, actors, users } = await withTenant(tenantId, async (tx) => {
    // One transaction runs one query at a time, so these run in sequence.
    const actions = await tx.auditEvent.groupBy({
      by: ["action"],
      where: { tenantId },
      orderBy: { action: "asc" },
    });
    const entityTypes = await tx.auditEvent.groupBy({
      by: ["entityType"],
      where: { tenantId, entityType: { not: null } },
      orderBy: { entityType: "asc" },
    });
    const actors = await tx.auditEvent.groupBy({ by: ["actorUserId"], where: { tenantId } });
    const actorIds = actors.map((a) => a.actorUserId).filter((id): id is string => id !== null);
    const users = await tx.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, email: true, displayName: true },
      orderBy: { displayName: "asc" },
    });
    return { actions, entityTypes, actors, users };
  });
  return {
    actions: actions.map((a) => a.action),
    entityTypes: entityTypes.map((e) => e.entityType).filter((t): t is string => t !== null),
    actors: users,
    hasSystemEvents: actors.some((a) => a.actorUserId === null),
  };
}

/** The latest changes to one record, newest first, for its "History" section. */
export async function entityHistory(tenantId: string, entityType: string, entityId: string) {
  const rows = await withTenant(tenantId, (tx) =>
    tx.auditEvent.findMany({
      where: { tenantId, entityType, entityId },
      include: { actor: { select: { email: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    }),
  );
  return rows.map((h) => ({
    id: h.id,
    action: h.action,
    at: h.createdAt,
    actorEmail: h.actor?.email ?? "system",
    metadata: (h.metadata ?? {}) as Record<string, unknown>,
  }));
}

export type HistoryEntry = Awaited<ReturnType<typeof entityHistory>>[number];

/**
 * History without some fields, for options the organisation does not have (US-123).
 * Changes that touched only those fields are left out.
 */
export function withoutFields(entries: HistoryEntry[], fields: readonly string[]): HistoryEntry[] {
  const strip = (side: unknown) =>
    Object.fromEntries(Object.entries(side ?? {}).filter(([key]) => !fields.includes(key)));
  return entries.flatMap((h) => {
    const after = strip(h.metadata.after);
    if (h.action.endsWith(".updated") && Object.keys(after).length === 0) return [];
    return [{ ...h, metadata: { ...h.metadata, before: strip(h.metadata.before), after } }];
  });
}
