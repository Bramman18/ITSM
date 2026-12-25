import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { requirePageAccess } from "@/modules/platform/auth/current";
import { listTenants } from "@/modules/platform/tenants/service";
import { PageShell, formatDateTime, primaryLinkClass } from "@/components/page-shell";
import { StatusBadge } from "./ui";

export const metadata: Metadata = { title: "Tenants" };

export default function TenantsPage() {
  return (
    <PageShell
      title="Tenants"
      actions={
        <Link href="/app/platform/tenants/new" className={primaryLinkClass}>
          New tenant
        </Link>
      }
    >
      <Suspense fallback={<p className="text-sm text-zinc-500">Loading tenants…</p>}>
        <TenantTable />
      </Suspense>
    </PageShell>
  );
}

async function TenantTable() {
  await requirePageAccess("/app/platform/tenants");
  const tenants = await listTenants();

  if (tenants.length === 0) {
    return <p className="text-sm text-zinc-600 dark:text-zinc-400">No tenants yet.</p>;
  }

  return (
    <div className="bg-surface overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
      <table className="w-full text-left text-sm">
        <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
          <tr>
            <th className="px-4 py-3 font-medium">Name</th>
            <th className="px-4 py-3 font-medium">Short code</th>
            <th className="px-4 py-3 font-medium">Status</th>
            <th className="px-4 py-3 text-right font-medium">Members</th>
            <th className="px-4 py-3 font-medium">Created</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
          {tenants.map((t) => (
            <tr key={t.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900">
              <td className="px-4 py-3">
                <Link
                  href={`/app/platform/tenants/${t.id}`}
                  className="text-link font-medium hover:underline"
                >
                  {t.name}
                </Link>
              </td>
              <td className="px-4 py-3 font-mono text-xs">{t.slug}</td>
              <td className="px-4 py-3">
                <StatusBadge status={t.status} />
              </td>
              <td className="px-4 py-3 text-right tabular-nums">{t.memberCount}</td>
              <td className="px-4 py-3 text-zinc-600 dark:text-zinc-400">
                {formatDateTime(t.createdAt)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
