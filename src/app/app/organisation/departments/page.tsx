import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageShell, primaryLinkClass } from "@/components/page-shell";
import { Alert } from "@/components/ui";
import { hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { listDepartments } from "@/modules/platform/organisation/service";
import { OrgTabs } from "../org-client";
import { LOADING } from "@/components/record-view";

export const metadata: Metadata = { title: "Departments" };

export default function DepartmentsPage(props: PageProps<"/app/organisation/departments">) {
  return (
    <Suspense fallback={LOADING}>
      <Departments {...props} />
    </Suspense>
  );
}

async function Departments({ searchParams }: PageProps<"/app/organisation/departments">) {
  const user = await requirePageAccess("/app/organisation/departments");
  const [rows, query] = await Promise.all([listDepartments(user.tenant.id), searchParams]);
  const canManage = hasPermissions(user, "organisation:manage");

  return (
    <PageShell
      title="Organisation"
      actions={
        canManage ? (
          <Link href="/app/organisation/departments/new" className={primaryLinkClass}>
            Add department
          </Link>
        ) : null
      }
    >
      <OrgTabs />
      {query.deleted ? <Alert tone="info">The department was removed.</Alert> : null}
      {rows.length === 0 ? (
        <p className="text-sm text-zinc-500">
          No departments yet.
          {canManage ? " Add your first one to start mapping your organisation." : ""}
        </p>
      ) : (
        <div className="bg-surface overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">Department</th>
                <th className="px-4 py-3 font-medium">Code</th>
                <th className="px-4 py-3 font-medium">Cost centre</th>
                <th className="px-4 py-3 font-medium">Sub-departments</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {rows.map((d) => (
                <tr key={d.id} className="hover:bg-zinc-50 dark:hover:bg-zinc-900">
                  <td className="px-4 py-3" style={{ paddingLeft: `${1 + d.depth * 1.5}rem` }}>
                    {d.depth > 0 ? <span className="mr-1 text-zinc-400">└</span> : null}
                    <Link
                      href={`/app/organisation/departments/${d.id}`}
                      className="text-link font-medium hover:underline"
                    >
                      {d.name}
                    </Link>
                  </td>
                  <td className="px-4 py-3">{d.code ?? "—"}</td>
                  <td className="px-4 py-3">{d.costCentre ?? "—"}</td>
                  <td className="px-4 py-3">{d.childCount || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageShell>
  );
}
