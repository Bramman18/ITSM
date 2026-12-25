import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { Alert } from "@/components/ui";
import { PageShell, formatDateTime, primaryLinkClass } from "@/components/page-shell";
import { hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { listMembers } from "@/modules/platform/users/service";
import { MemberStateBadge } from "./member-ui";

export const metadata: Metadata = { title: "Users and roles" };

export default function PeoplePage(props: PageProps<"/app/people">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl px-6 py-10 text-sm text-zinc-500">Loading…</main>
      }
    >
      <People {...props} />
    </Suspense>
  );
}

async function People({ searchParams }: PageProps<"/app/people">) {
  const user = await requirePageAccess("/app/people");
  const [members, query] = await Promise.all([listMembers(user.tenant.id), searchParams]);
  const canInvite = hasPermissions(user, "user:manage", "role:manage");

  return (
    <PageShell
      title="Users and roles"
      actions={
        canInvite ? (
          <Link href="/app/people/invite" className={primaryLinkClass}>
            Invite person
          </Link>
        ) : null
      }
    >
      {query.cancelled ? <Alert tone="info">The invitation was cancelled.</Alert> : null}
      {query.removed ? (
        <Alert tone="info">
          The person was removed from your organisation. Their history stays in the audit log.
        </Alert>
      ) : null}
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {members.length} {members.length === 1 ? "person" : "people"} in {user.tenant.name}.
      </p>
      <div className="bg-surface overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
        <table className="w-full text-left text-sm">
          <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
            <tr>
              <th className="px-4 py-3 font-medium">Name</th>
              <th className="px-4 py-3 font-medium">Roles</th>
              <th className="px-4 py-3 font-medium">Status</th>
              <th className="px-4 py-3 font-medium">Last sign-in</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {members.map((m) => (
              <tr key={m.userId} className="hover:bg-zinc-50 dark:hover:bg-zinc-900">
                <td className="px-4 py-3">
                  <Link
                    href={`/app/people/${m.userId}`}
                    className="text-link font-medium hover:underline"
                  >
                    {m.displayName}
                  </Link>
                  <p className="text-xs text-zinc-500">{m.email}</p>
                </td>
                <td className="px-4 py-3">{m.roles.map((r) => r.name).join(", ") || "—"}</td>
                <td className="px-4 py-3">
                  <MemberStateBadge state={m.state} />
                </td>
                <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                  {m.lastLoginAt ? formatDateTime(m.lastLoginAt) : "Never"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </PageShell>
  );
}
