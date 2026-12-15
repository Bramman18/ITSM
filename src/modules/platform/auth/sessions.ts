import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { db, withTenant } from "@/server/db";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { notify } from "@/modules/platform/notifications/service";
import { AUTH_POLICY } from "./policy";
import { describeUserAgent } from "./user-agent";

/**
 * Seeing and ending sessions (US-110). People manage their own sessions; an
 * organisation administrator can end a member's sessions in that organisation only.
 */

/** Sessions that still work at `now` (same rule as `sessionState`). */
function openSessions(now: Date): Prisma.SessionWhereInput {
  return {
    revokedAt: null,
    expiresAt: { gt: now },
    lastSeenAt: { gte: new Date(now.getTime() - AUTH_POLICY.sessionIdleMinutes * 60_000) },
  };
}

export interface SessionView {
  id: string;
  device: string;
  ipAddress: string | null;
  signedInAt: Date;
  lastSeenAt: Date;
  organisation: string | null;
  current: boolean;
}

/** The user's open sessions, the current one first, then most recently used. */
export async function listMySessions(
  userId: string,
  currentSessionId: string,
  now = new Date(),
): Promise<SessionView[]> {
  const rows = await db.session.findMany({
    where: { userId, ...openSessions(now) },
    include: { tenant: { select: { name: true } } },
    orderBy: { lastSeenAt: "desc" },
  });
  return rows
    .map((s) => ({
      id: s.id,
      device: describeUserAgent(s.userAgent),
      ipAddress: s.ipAddress,
      signedInAt: s.createdAt,
      lastSeenAt: s.lastSeenAt,
      organisation: s.tenant?.name ?? null,
      current: s.id === currentSessionId,
    }))
    .sort((a, b) => Number(b.current) - Number(a.current));
}

/**
 * End one of the user's own sessions, other than the current one. Someone else's
 * session id is treated like an unknown one.
 */
export async function endMySession(
  input: { userId: string; currentSessionId: string; sessionId: string; tenantId: string | null },
  ipAddress: string | null,
  now = new Date(),
): Promise<{ ok: boolean }> {
  if (input.sessionId === input.currentSessionId) return { ok: false };
  return db.$transaction(async (tx) => {
    const { count } = await tx.session.updateMany({
      where: { id: input.sessionId, userId: input.userId, ...openSessions(now) },
      data: { revokedAt: now },
    });
    if (count === 0) return { ok: false };
    await writeAudit(
      {
        action: "auth.session_ended",
        actorUserId: input.userId,
        tenantId: input.tenantId,
        entityType: "Session",
        entityId: input.sessionId,
        ipAddress,
      },
      tx,
    );
    return { ok: true };
  });
}

/** End every session of the user except the current one. */
export async function endMyOtherSessions(
  input: { userId: string; currentSessionId: string; tenantId: string | null },
  ipAddress: string | null,
  now = new Date(),
): Promise<{ ended: number }> {
  return db.$transaction(async (tx) => {
    const { count } = await tx.session.updateMany({
      where: { userId: input.userId, id: { not: input.currentSessionId }, ...openSessions(now) },
      data: { revokedAt: now },
    });
    if (count > 0) {
      await writeAudit(
        {
          action: "auth.other_sessions_ended",
          actorUserId: input.userId,
          tenantId: input.tenantId,
          metadata: { sessionsEnded: count },
          ipAddress,
        },
        tx,
      );
    }
    return { ended: count };
  });
}

/** How many open sessions a member has in this organisation (other organisations are not counted). */
export async function countMemberSessions(
  tenantId: string,
  userId: string,
  now = new Date(),
): Promise<number> {
  return db.session.count({ where: { userId, tenantId, ...openSessions(now) } });
}

export type EndMemberSessionsResult =
  { ok: true; ended: number } | { ok: false; error: "not_found" | "self" };

/**
 * An administrator ends all of a member's sessions working in this organisation.
 * Callers must have checked `user:manage`. Sessions in other organisations, and
 * sessions not working in any organisation, are left alone.
 */
export async function endMemberSessions(
  input: { tenantId: string; userId: string },
  actor: Actor,
  now = new Date(),
): Promise<EndMemberSessionsResult> {
  if (input.userId === actor.actorUserId) return { ok: false, error: "self" };
  return withTenant(input.tenantId, async (tx) => {
    // Row-Level Security: another organisation's member is simply not found.
    const membership = await tx.membership.findUnique({
      where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
      include: { user: { select: { email: true } } },
    });
    if (!membership) return { ok: false, error: "not_found" } as const;
    const { count } = await tx.session.updateMany({
      where: { userId: input.userId, tenantId: input.tenantId, ...openSessions(now) },
      data: { revokedAt: now },
    });
    await writeAudit(
      {
        action: "user.sessions_ended",
        tenantId: input.tenantId,
        actorUserId: actor.actorUserId,
        entityType: "Membership",
        entityId: membership.id,
        metadata: { email: membership.user.email, sessionsEnded: count },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    if (count > 0) {
      const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: input.tenantId } });
      await notify(
        {
          tenantId: input.tenantId,
          recipientUserIds: [input.userId],
          actorUserId: actor.actorUserId,
          type: "user.sessions_ended",
          title: `You were signed out of ${tenant.name}`,
          body: `An administrator ended ${count === 1 ? "1 session" : `${count} sessions`}. If you did not expect this, check your sessions.`,
          link: "/app/account/sessions",
        },
        tx,
      );
    }
    return { ok: true, ended: count } as const;
  });
}
