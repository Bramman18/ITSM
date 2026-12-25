import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageShell, primaryLinkClass } from "@/components/page-shell";
import { Alert } from "@/components/ui";
import { hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { countryName } from "@/modules/platform/organisation/reference";
import { listLocations } from "@/modules/platform/organisation/service";
import { OrgTabs } from "../org-client";
import { LOADING } from "@/components/record-view";

export const metadata: Metadata = { title: "Locations" };

export default function LocationsPage(props: PageProps<"/app/organisation/locations">) {
  return (
    <Suspense fallback={LOADING}>
      <Locations {...props} />
    </Suspense>
  );
}

async function Locations({ searchParams }: PageProps<"/app/organisation/locations">) {
  const user = await requirePageAccess("/app/organisation/locations");
  const [rows, query] = await Promise.all([listLocations(user.tenant.id), searchParams]);
  const canManage = hasPermissions(user, "organisation:manage");

  return (
    <PageShell
      title="Organisation"
      actions={
        canManage ? (
          <Link href="/app/organisation/locations/new" className={primaryLinkClass}>
            Add location
          </Link>
        ) : null
      }
    >
      <OrgTabs />
      {query.deleted ? <Alert tone="info">The location was removed.</Alert> : null}
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">
          No locations yet.{canManage ? " Add offices, sites and data centres here." : ""}
        </p>
      ) : (
        <div className="bg-surface overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">Location</th>
                <th className="px-4 py-3 font-medium">City</th>
                <th className="px-4 py-3 font-medium">State / region</th>
                <th className="px-4 py-3 font-medium">Country</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {rows.map((l) => (
                <tr key={l.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900">
                  <td className="px-4 py-3">
                    <Link
                      href={`/app/organisation/locations/${l.id}`}
                      className="text-link font-medium hover:underline"
                    >
                      {l.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{l.city ?? "—"}</td>
                  <td className="px-4 py-3">{l.region ?? "—"}</td>
                  <td className="px-4 py-3">{l.country ? countryName(l.country) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageShell>
  );
}
