import "server-only";
import { withTenant, type Tx } from "@/server/db";

/**
 * In-app notifications (US-116). Every notification belongs to one tenant and one
 * recipient. Other modules call `notify` inside the transaction of the change it
 * describes, so a change that fails never leaves a notification behind.
 *
 * Notifications are not audited: the change that caused one already is.
 */

export const NOTIFICATION_LIST_LIMIT = 100;

export interface NotificationInput {
  tenantId: string;
  recipientUserIds: string[];
  /** Who caused it; never notified about their own action. Null for the system. */
  actorUserId: string | null;
  /** What happened, e.g. "role.assignment_changed". */
  type: string;
  title: string;
  body?: string;
  /** A page inside the application, e.g. "/app/people". */
  link?: string;
}

/**
 * Create notifications. `tx` must be a transaction in this tenant's context
 * (`withTenant`); Row-Level Security refuses rows for any other tenant.
 * Returns how many were created.
 */
export async function notify(input: NotificationInput, tx: Tx): Promise<number> {
  if (input.link !== undefined && !isAppLink(input.link)) {
    throw new Error(`Notification links must be application paths: ${input.link}`);
  }
  const recipients = [...new Set(input.recipientUserIds)].filter((id) => id !== input.actorUserId);
  if (recipients.length === 0) return 0;
  // No RETURNING: plain inserts, like audit events.
  const { count } = await tx.notification.createMany({
    data: recipients.map((recipientUserId) => ({
      tenantId: input.tenantId,
      recipientUserId,
      actorUserId: input.actorUserId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      link: input.link ?? null,
    })),
  });
  return count;
}

/** Only paths inside the application, never another site (no open redirects). */
export function isAppLink(link: string): boolean {
  return /^\/app(\/[\w\-./[\]]*)?(\?[\w\-=&.%]*)?$/.test(link) && !link.includes("..");
}

export async function countUnread(tenantId: string, userId: string): Promise<number> {
  return withTenant(tenantId, (tx) =>
    tx.notification.count({ where: { tenantId, recipientUserId: userId, readAt: null } }),
  );
}

export async function listNotifications(tenantId: string, userId: string) {
  const rows = await withTenant(tenantId, (tx) =>
    tx.notification.findMany({
      where: { tenantId, recipientUserId: userId },
      include: { actor: { select: { displayName: true } } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: NOTIFICATION_LIST_LIMIT,
    }),
  );
  return rows.map((n) => ({
    id: n.id,
    type: n.type,
    title: n.title,
    body: n.body,
    link: n.link,
    actorName: n.actor?.displayName ?? null,
    createdAt: n.createdAt,
    read: n.readAt !== null,
  }));
}

export type NotificationView = Awaited<ReturnType<typeof listNotifications>>[number];

/**
 * Mark one of my notifications read and return where it leads. Another person's
 * notification is treated like an unknown one.
 */
export async function openNotification(
  input: { tenantId: string; userId: string; notificationId: string },
  now = new Date(),
): Promise<{ ok: true; link: string | null } | { ok: false }> {
  return withTenant(input.tenantId, async (tx) => {
    const n = await tx.notification.findFirst({
      where: { id: input.notificationId, tenantId: input.tenantId, recipientUserId: input.userId },
    });
    if (!n) return { ok: false } as const;
    if (!n.readAt) await tx.notification.update({ where: { id: n.id }, data: { readAt: now } });
    return { ok: true, link: n.link && isAppLink(n.link) ? n.link : null } as const;
  });
}

export async function markAllRead(
  tenantId: string,
  userId: string,
  now = new Date(),
): Promise<number> {
  const { count } = await withTenant(tenantId, (tx) =>
    tx.notification.updateMany({
      where: { tenantId, recipientUserId: userId, readAt: null },
      data: { readAt: now },
    }),
  );
  return count;
}
