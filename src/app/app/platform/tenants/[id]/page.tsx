import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Alert } from "@/components/ui";
import { requirePageAccess } from "@/modules/platform/auth/current";
import { getTenantDetail } from "@/modules/platform/tenants/service";
import { resendSetupLinkAction } from "../actions";
import { PageShell, formatDateTime } from "@/components/page-shell";
import { StatusBadge } from "../ui";
import { FeaturesForm } from "./features-form";
import { StatusForm } from "./status-form";

export const metadata: Metadata = { title: "Tenant" };

const ACTION_LABELS: Record<string, string> = {
  "platform.tenant_created": "Tenant created",
  "platform.tenant_admin_invited": "Administrator invited",
  "platform.tenant_features_changed": "Features changed",
  "platform.tenant_suspended": "Suspended",
  "platform.tenant_reactivated": "Reactivated",
};

export default function TenantDetailPage(props: PageProps<"/app/platform/tenants/[id]">) {
  return (
    <Suspense
      fallback={
        <main className="mx-auto w-full max-w-5xl px-6 py-10 text-sm text-zinc-500">Loading…</main>
      }
    >
      <TenantDetail {...props} />
    </Suspense>
  );
}

async function TenantDetail({ params, searchParams }: PageProps<"/app/platform/tenants/[id]">) {
  await requirePageAccess("/app/platform/tenants/[id]");
  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();

  const tenant = await getTenantDetail(id);
  if (!tenant) notFound();
  const query = await searchParams;

  return (
    <PageShell title={tenant.name} back={{ href: "/app/platform/tenants", label: "Tenants" }}>
      <Notices query={query} />

      <section className="bg-surface grid gap-4 rounded-lg border border-zinc-200 p-5 text-sm sm:grid-cols-2 dark:border-zinc-800">
        <Item label="Status">
          <StatusBadge status={tenant.status} />
        </Item>
        <Item label="Short code">
          <span className="font-mono text-xs">{tenant.slug}</span>
        </Item>
        <Item label="Organisations">
          {tenant.organisations.map((o) => o.name).join(", ") || "—"}
        </Item>
        <Item label="Members">{tenant.memberCount}</Item>
        <Item label="Created">{formatDateTime(tenant.createdAt)}</Item>
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">Administrators</h2>
        <ul className="bg-surface divide-y divide-zinc-200 rounded-lg border border-zinc-200 text-sm dark:divide-zinc-800 dark:border-zinc-800">
          {tenant.admins.map((a) => (
            <li
              key={a.userId}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
            >
              <div>
                <p className="font-medium">{a.displayName}</p>
                <p className="text-zinc-600 dark:text-zinc-400">{a.email}</p>
              </div>
              {a.awaitingPassword ? (
                <form action={resendSetupLinkAction} className="flex items-center gap-3">
                  <span className="text-xs text-amber-700 dark:text-amber-300">
                    Has not set a password yet
                  </span>
                  <input type="hidden" name="tenantId" value={tenant.id} />
                  <input type="hidden" name="userId" value={a.userId} />
                  <button
                    type="submit"
                    className="bg-surface hover:border-brand rounded-md border border-zinc-300 px-3 py-1.5 text-xs dark:border-zinc-700"
                  >
                    Re-send set-up link
                  </button>
                </form>
              ) : (
                <span className="text-xs text-green-700 dark:text-green-300">Active account</span>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="bg-surface flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="text-sm font-semibold">Features</h2>
        <p className="text-sm text-zinc-600 dark:text-zinc-400">
          What this customer can use. People, roles, organisation, notifications and the audit log
          are always included. Switching something off hides it and keeps its data.
        </p>
        <FeaturesForm key={tenant.features.join()} tenantId={tenant.id} enabled={tenant.features} />
      </section>

      <section className="bg-surface flex flex-col gap-3 rounded-lg border border-zinc-200 p-5 dark:border-zinc-800">
        <h2 className="text-sm font-semibold">
          {tenant.status === "SUSPENDED" ? "Reactivate" : "Suspend"}
        </h2>
        {tenant.status === "SUSPENDED" ? (
          <StatusForm tenantId={tenant.id} action="reactivate" />
        ) : tenant.status === "CLOSED" ? (
          <p className="text-sm text-zinc-600">This tenant is closed.</p>
        ) : (
          <StatusForm tenantId={tenant.id} action="suspend" />
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="text-sm font-semibold">History</h2>
        <ul className="flex flex-col gap-2 text-sm">
          {tenant.history.map((h) => (
            <li key={h.id} className="flex flex-wrap gap-x-3 text-zinc-700 dark:text-zinc-300">
              <span className="text-zinc-500">{formatDateTime(h.at)}</span>
              <span className="font-medium">{ACTION_LABELS[h.action] ?? h.action}</span>
              <span className="text-zinc-500">by {h.actorEmail}</span>
              {h.detail ? <span>— {h.detail}</span> : null}
              {h.reason ? <span>— “{h.reason}”</span> : null}
            </li>
          ))}
        </ul>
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
  const created = query.created;
  const email = query.email;
  const resend = query.resend;
  const emailNote =
    email === "sent"
      ? "The email has been sent."
      : "The email could not be sent — check the email settings, then use “Re-send set-up link”.";

  if (created === "setup_link_sent") {
    return (
      <Alert tone="info">
        Tenant created. The administrator was invited to set a password. {emailNote}
      </Alert>
    );
  }
  if (created === "access_email_sent") {
    return (
      <Alert tone="info">
        Tenant created. The administrator already had a Nexora account and was told about their new
        access. {emailNote}
      </Alert>
    );
  }
  if (query.features === "saved") return <Alert tone="info">Features saved.</Alert>;
  if (resend === "sent") return <Alert tone="info">A new set-up link has been emailed.</Alert>;
  if (resend === "not-sent")
    return <Alert>A new link was created but the email could not be sent.</Alert>;
  if (resend === "failed")
    return <Alert>This person already has a password; no link was sent.</Alert>;
  return null;
}
