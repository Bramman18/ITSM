import type { Metadata } from "next";
import { Suspense } from "react";
import { Alert } from "@/components/ui";
import { PageShell, formatDateTime } from "@/components/page-shell";
import { Detail, DetailGrid } from "@/components/record-view";
import { requirePageAccess } from "@/modules/platform/auth/current";
import { AUTH_POLICY } from "@/modules/platform/auth/policy";
import { listMySessions } from "@/modules/platform/auth/sessions";
import { endOtherSessionsAction, endSessionAction } from "./actions";

export const metadata: Metadata = { title: "My account" };

export default function SessionsPage(props: PageProps<"/app/account/sessions">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl px-6 py-10 text-sm text-zinc-500">Loading…</main>
      }
    >
      <Sessions {...props} />
    </Suspense>
  );
}

async function Sessions({ searchParams }: PageProps<"/app/account/sessions">) {
  const user = await requirePageAccess("/app/account/sessions");
  const [sessions, query] = await Promise.all([
    listMySessions(user.userId, user.sessionId),
    searchParams,
  ]);
  const others = sessions.filter((s) => !s.current).length;

  return (
    <PageShell title="My account">
      <DetailGrid>
        <Detail label="Name">{user.displayName}</Detail>
        <Detail label="Email">{user.email}</Detail>
        <Detail label="Organisation">{user.tenant?.name}</Detail>
        <Detail label="Roles">
          {[...(user.isPlatformAdmin ? ["Nexora owner"] : []), ...user.roles].join(", ")}
        </Detail>
      </DetailGrid>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">Where you are signed in</h2>
        {others > 0 ? (
          <form action={endOtherSessionsAction}>
            <button
              type="submit"
              className="rounded-md border border-red-300 px-3 py-1.5 text-sm text-red-700 hover:border-red-600 dark:border-red-900 dark:text-red-300"
            >
              Sign out all other sessions
            </button>
          </form>
        ) : null}
      </div>
      <Notice ended={query.ended} />
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        If you do not recognise a session, end it and change your password. Sessions end by
        themselves after {AUTH_POLICY.sessionIdleMinutes} minutes without activity or{" "}
        {AUTH_POLICY.sessionAbsoluteHours} hours after sign-in.
      </p>
      <div className="bg-surface overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-2 font-medium">Device</th>
              <th className="px-4 py-2 font-medium">IP address</th>
              <th className="px-4 py-2 font-medium">Signed in</th>
              <th className="px-4 py-2 font-medium">Last activity</th>
              <th className="px-4 py-2 font-medium">Organisation</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {sessions.map((s) => (
              <tr key={s.id}>
                <td className="px-4 py-3">
                  <span className="font-medium">{s.device}</span>
                  {s.current ? (
                    <span className="bg-brand-soft text-brand-ink ring-brand-line ml-2 inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1">
                      This device
                    </span>
                  ) : null}
                </td>
                <td className="px-4 py-3 whitespace-nowrap">{s.ipAddress ?? "Unknown"}</td>
                <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(s.signedInAt)}</td>
                <td className="px-4 py-3 whitespace-nowrap">{formatDateTime(s.lastSeenAt)}</td>
                <td className="px-4 py-3">{s.organisation ?? "—"}</td>
                <td className="px-4 py-3 text-right">
                  {s.current ? (
                    <span className="text-xs text-zinc-500">Use “Sign out”</span>
                  ) : (
                    <form action={endSessionAction}>
                      <input type="hidden" name="sessionId" value={s.id} />
                      <button
                        type="submit"
                        className="text-sm whitespace-nowrap text-red-700 hover:underline dark:text-red-300"
                      >
                        End session
                      </button>
                    </form>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PageShell>
  );
}

function Notice({ ended }: { ended: string | string[] | undefined }) {
  if (ended === undefined) return null;
  if (ended === "failed")
    return <Alert>That session had already ended, or is not one of yours.</Alert>;
  if (ended === "0") return <Alert tone="info">There were no other sessions to end.</Alert>;
  if (ended === "1") return <Alert tone="info">Session ended. That device is signed out.</Alert>;
  return <Alert tone="info">{ended} sessions ended. Those devices are signed out.</Alert>;
}
