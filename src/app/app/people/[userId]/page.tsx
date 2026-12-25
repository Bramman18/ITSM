import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui";
import { PageShell, formatDateTime } from "@/components/page-shell";
import { hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { countMemberSessions } from "@/modules/platform/auth/sessions";
import { getMember, listTenantRoles } from "@/modules/platform/users/service";
import { cancelInvitationAction, endSessionsAction, resendInvitationAction } from "../actions";
import { MemberStateBadge } from "../member-ui";
import { RoleCheckboxes } from "../role-checkboxes";
import { MemberStatusForm } from "./member-status-form";
import { RolesForm } from "./roles-form";

export const metadata: Metadata = { title: "Person" };

const ACTION_LABELS: Record<string, string> = {
  "user.invited": "Invited",
  "user.invitation_resent": "Invitation re-sent",
  "role.assignment_changed": "Roles changed",
  "user.suspended": "Suspended",
  "user.reactivated": "Reactivated",
  "user.sessions_ended": "Sessions ended",
};

export default function MemberPage(props: PageProps<"/app/people/[userId]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl px-6 py-10 text-sm text-zinc-500">Loading…</main>
      }
    >
      <Member {...props} />
    </Suspense>
  );
}

async function Member({ params, searchParams }: PageProps<"/app/people/[userId]">) {
  const user = await requirePageAccess("/app/people/[userId]");
  const { userId } = await params;
  if (!z.uuid().safeParse(userId).success) notFound();

  const [member, roles, query, sessionCount] = await Promise.all([
    getMember(user.tenant.id, userId),
    listTenantRoles(user.tenant.id),
    searchParams,
    countMemberSessions(user.tenant.id, userId),
  ]);
  if (!member) notFound();

  const canManageRoles = hasPermissions(user, "role:manage");
  const canManageUsers = hasPermissions(user, "user:manage");
  const roleNames = new Map(roles.map((r) => [r.key, r.name]));
  const names = (keys: unknown) =>
    Array.isArray(keys) ? keys.map((k) => roleNames.get(String(k)) ?? String(k)).join(", ") : "";

  return (
    <PageShell title={member.displayName} back={{ href: "/app/people", label: "Users and roles" }}>
      <Notices query={query} />

      <section className="bg-surface grid gap-4 rounded-lg border border-zinc-200 p-5 text-sm sm:grid-cols-2 dark:border-zinc-800">
        <Item label="Email">{member.email}</Item>
        <Item label="Status">
          <MemberStateBadge state={member.state} />
        </Item>
        <Item label="Member since">{formatDateTime(member.joinedAt)}</Item>
        <Item label="Last sign-in">
          {member.lastLoginAt ? formatDateTime(member.lastLoginAt) : "Never"}
        </Item>
      </section>

      {member.state === "pending" && canManageUsers ? (
        <section className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-amber-50/50 p-5 text-sm dark:border-amber-900 dark:bg-amber-950/30">
          <h2 className="font-semibold">Invitation pending</h2>
          <p className="text-zinc-700 dark:text-zinc-300">
            {member.displayName} has not set a password yet. Links expire after 7 days.
          </p>
          <div className="flex flex-wrap gap-3">
            <form action={resendInvitationAction}>
              <input type="hidden" name="userId" value={member.userId} />
              <button
                type="submit"
                className="hover:border-brand dark:bg-surface rounded-md border border-zinc-300 bg-white px-3 py-1.5 dark:border-zinc-700"
              >
                Re-send invitation
              </button>
            </form>
            <form action={cancelInvitationAction}>
              <input type="hidden" name="userId" value={member.userId} />
              <button
                type="submit"
                className="dark:bg-surface rounded-md border border-red-300 bg-white px-3 py-1.5 text-red-700 hover:border-red-600 dark:border-red-900 dark:text-red-300"
              >
                Cancel invitation
              </button>
            </form>
          </div>
        </section>
      ) : null}

      {member.state !== "pending" && canManageUsers && member.userId !== user.userId ? (
        <section className="bg-surface flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
          <h2 className="text-sm font-semibold">Access</h2>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-zinc-700 dark:text-zinc-300">
              {sessionCount === 0
                ? "Not signed in to this organisation at the moment."
                : `Signed in to this organisation on ${sessionCount} ${sessionCount === 1 ? "device" : "devices"}.`}
            </span>
            {sessionCount > 0 ? (
              <form action={endSessionsAction}>
                <input type="hidden" name="userId" value={member.userId} />
                <button
                  type="submit"
                  className="dark:bg-surface rounded-md border border-zinc-300 bg-white px-3 py-1.5 hover:border-red-600 dark:border-zinc-700"
                >
                  Sign out of this organisation everywhere
                </button>
              </form>
            ) : null}
          </div>
          <MemberStatusForm
            userId={member.userId}
            name={member.displayName}
            suspended={member.state === "suspended"}
          />
        </section>
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">Roles</h2>
        {canManageRoles ? (
          <RolesForm userId={member.userId} roles={roles} selected={member.roleKeys} />
        ) : (
          <RoleCheckboxes roles={roles} selected={member.roleKeys} disabled />
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">History</h2>
        {member.history.length === 0 ? (
          <p className="text-sm text-zinc-500">No changes recorded.</p>
        ) : (
          <ul className="flex flex-col gap-2 text-sm">
            {member.history.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-3 text-zinc-700 dark:text-zinc-300">
                <span className="text-zinc-500">{formatDateTime(h.at)}</span>
                <span className="font-medium">{ACTION_LABELS[h.action] ?? h.action}</span>
                <span className="text-zinc-500">by {h.actorEmail}</span>
                {h.action === "role.assignment_changed" ? (
                  <span>
                    {names(h.metadata.before)} → {names(h.metadata.after)}
                  </span>
                ) : h.action === "user.invited" ? (
                  <span>as {names(h.metadata.roles)}</span>
                ) : typeof h.metadata.reason === "string" ? (
                  <span>“{h.metadata.reason}”</span>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>
    </PageShell>
  );
}

function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-zinc-500 uppercase">{label}</span>
      <span>{children}</span>
    </div>
  );
}

function Notices({ query }: { query: Record<string, string | string[] | undefined> }) {
  if (query.sessions === "failed")
    return <Alert>The sessions could not be ended. Reload the page.</Alert>;
  if (typeof query.sessions === "string")
    return (
      <Alert tone="info">
        {query.sessions === "1" ? "1 session" : `${query.sessions} sessions`} ended in this
        organisation.
      </Alert>
    );
  if (query.changed === "suspend")
    return (
      <Alert tone="info">
        Suspended. They can no longer work in this organisation; their roles are kept.
      </Alert>
    );
  if (query.changed === "reactivate")
    return <Alert tone="info">Reactivated. Their roles apply again.</Alert>;
  if (query.invited === "sent") return <Alert tone="info">Invitation sent.</Alert>;
  if (query.invited === "not-sent")
    return (
      <Alert>
        The person was added, but the email could not be sent. Check the email settings, then use
        “Re-send invitation”.
      </Alert>
    );
  if (query.resent === "sent")
    return <Alert tone="info">A new invitation link has been emailed.</Alert>;
  if (query.resent === "not-sent")
    return <Alert>A new link was created but the email could not be sent.</Alert>;
  if (query.resent === "failed")
    return <Alert>This person has already set a password; no invitation was sent.</Alert>;
  if (query.cancel === "failed")
    return (
      <Alert>
        The invitation could not be cancelled: the person has already set a password, or they are
        the only administrator.
      </Alert>
    );
  return null;
}
