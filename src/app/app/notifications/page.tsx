import type { Metadata } from "next";
import { Suspense } from "react";
import { PageShell, formatDateTime } from "@/components/page-shell";
import { requirePageAccess } from "@/modules/platform/auth/current";
import {
  NOTIFICATION_LIST_LIMIT,
  listNotifications,
} from "@/modules/platform/notifications/service";
import { markAllReadAction, openNotificationAction } from "./actions";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl px-6 py-10 text-sm text-zinc-500">Loading…</main>
      }
    >
      <Notifications />
    </Suspense>
  );
}

async function Notifications() {
  const user = await requirePageAccess("/app/notifications");
  const items = await listNotifications(user.tenant.id, user.userId);
  const unread = items.filter((n) => !n.read).length;

  return (
    <PageShell
      title="Notifications"
      actions={
        unread > 0 ? (
          <form action={markAllReadAction}>
            <button
              type="submit"
              className="rounded-md border border-zinc-300 px-3 py-1.5 text-sm hover:border-blue-600 dark:border-zinc-700"
            >
              Mark all as read
            </button>
          </form>
        ) : null
      }
    >
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {unread === 0 ? "You are all caught up" : `${unread} unread`} in {user.tenant.name}.
        {items.length === NOTIFICATION_LIST_LIMIT
          ? ` Showing the latest ${NOTIFICATION_LIST_LIMIT}.`
          : ""}
      </p>
      {items.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
          No notifications yet. You will be told here when something changes for you.
        </p>
      ) : (
        <ul className="flex flex-col divide-y divide-zinc-200 rounded-lg border border-zinc-200 dark:divide-zinc-800 dark:border-zinc-800">
          {items.map((n) => (
            <li key={n.id}>
              <form action={openNotificationAction}>
                <input type="hidden" name="notificationId" value={n.id} />
                <button
                  type="submit"
                  className={`flex w-full gap-3 px-4 py-3 text-left text-sm hover:bg-zinc-50 dark:hover:bg-zinc-900 ${n.read ? "" : "bg-blue-50/60 dark:bg-blue-950/30"}`}
                >
                  <span
                    aria-hidden
                    className={`mt-1.5 size-2 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-blue-600"}`}
                  />
                  <span className="flex min-w-0 flex-col gap-0.5">
                    <span className={n.read ? "" : "font-semibold"}>
                      {n.title}
                      {n.read ? null : <span className="sr-only"> (unread)</span>}
                    </span>
                    {n.body ? (
                      <span className="text-zinc-600 dark:text-zinc-400">{n.body}</span>
                    ) : null}
                    <span className="text-xs text-zinc-500">
                      {formatDateTime(n.createdAt)}
                      {n.actorName ? ` · by ${n.actorName}` : ""}
                    </span>
                  </span>
                </button>
              </form>
            </li>
          ))}
        </ul>
      )}
    </PageShell>
  );
}
