import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, primaryLinkClass } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import {
  APPLICATION_CATEGORIES,
  APPLICATION_STATUSES,
  listApplications,
} from "@/modules/applications/service";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import {
  ApplicationStatusBadge,
  CATEGORY_LABELS,
  CriticalityBadge,
  NoOwnerBadge,
} from "./application-ui";

export const metadata: Metadata = { title: "Applications" };

/** Query-string filters; anything malformed is ignored rather than causing an error. */
const Query = z.object({
  q: z.string().max(100).optional().catch(undefined),
  status: z
    .enum([...APPLICATION_STATUSES, "all"])
    .optional()
    .catch(undefined),
  category: z.enum(APPLICATION_CATEGORIES).optional().catch(undefined),
  owner: z.literal("none").optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const control = "rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950";

export default function ApplicationsPage(props: PageProps<"/app/applications">) {
  return (
    <Suspense fallback={LOADING}>
      <Applications {...props} />
    </Suspense>
  );
}

async function Applications({ searchParams }: PageProps<"/app/applications">) {
  const user = await requirePageAccess("/app/applications");
  const raw = await searchParams;
  const f = Query.parse({
    q: first(raw.q),
    status: first(raw.status),
    category: first(raw.category),
    owner: first(raw.owner),
    page: first(raw.page),
  });
  const result = await listApplications(user.tenant.id, {
    q: f.q,
    status: f.status,
    category: f.category,
    noOwner: f.owner === "none",
    page: f.page,
  });
  const canManage = hasPermissions(user, "application:manage");
  const showOwners = hasFeature(user, "applications.owners");
  const linkPeople = hasPermissions(user, "employee:read");
  const filtered = Boolean(f.q || f.status || f.category || f.owner);

  const pageHref = (page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    for (const key of ["q", "status", "category", "owner"] as const)
      if (f[key]) params.set(key, f[key]);
    return `/app/applications?${params}`;
  };

  return (
    <PageShell
      title="Applications"
      actions={
        canManage ? (
          <Link href="/app/applications/new" className={primaryLinkClass}>
            Add application
          </Link>
        ) : null
      }
    >
      <form
        method="get"
        role="search"
        aria-label="Find applications"
        className="flex flex-wrap items-end gap-3 text-sm"
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          <span className="font-medium">Search</span>
          <input
            name="q"
            defaultValue={f.q}
            placeholder="Name, vendor or description"
            className={control}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Category</span>
          <select name="category" defaultValue={f.category ?? ""} className={control}>
            <option value="">All categories</option>
            {APPLICATION_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Status</span>
          <select name="status" defaultValue={f.status ?? ""} className={control}>
            <option value="">Active</option>
            <option value="RETIRED">Retired</option>
            <option value="all">All</option>
          </select>
        </label>
        {showOwners ? (
          <label className="flex items-center gap-2 py-2">
            <input type="checkbox" name="owner" value="none" defaultChecked={f.owner === "none"} />
            No owner
          </label>
        ) : null}
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-4 py-2 font-medium hover:border-blue-600 dark:border-zinc-700"
        >
          Find
        </button>
        {filtered ? (
          <Link href="/app/applications" className="py-2 text-blue-600 hover:underline">
            Clear
          </Link>
        ) : null}
      </form>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {result.total} {result.total === 1 ? "application" : "applications"}
        {filtered ? " found" : ` in ${user.tenant.name}`}.
      </p>

      {result.applications.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
          {filtered
            ? "No applications match these filters."
            : canManage
              ? "No applications yet. Use “Add application” to record the first one."
              : "No applications have been recorded yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">Name</th>
                <th className="px-4 py-3 font-medium">Category</th>
                {showOwners ? <th className="px-4 py-3 font-medium">Owner</th> : null}
                <th className="px-4 py-3 font-medium">Criticality</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {result.applications.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`/app/applications/${a.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {a.name}
                    </Link>
                    {a.vendor ? <div className="text-xs text-zinc-500">{a.vendor}</div> : null}
                  </td>
                  <td className="px-4 py-3">{CATEGORY_LABELS[a.category]}</td>
                  {showOwners ? (
                    <td className="px-4 py-3">
                      {!a.owner ? (
                        <NoOwnerBadge />
                      ) : linkPeople ? (
                        <Link
                          href={`/app/employees/${a.owner.id}`}
                          className="text-blue-600 hover:underline"
                        >
                          {a.owner.name}
                        </Link>
                      ) : (
                        a.owner.name
                      )}
                    </td>
                  ) : null}
                  <td className="px-4 py-3">
                    <CriticalityBadge level={a.criticality} />
                  </td>
                  <td className="px-4 py-3">
                    <ApplicationStatusBadge status={a.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {result.pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {result.page > 1 ? (
            <Link href={pageHref(result.page - 1)} className="text-blue-600 hover:underline">
              ← Previous
            </Link>
          ) : null}
          <span className="text-zinc-500">
            Page {result.page} of {result.pages}
          </span>
          {result.page < result.pages ? (
            <Link href={pageHref(result.page + 1)} className="text-blue-600 hover:underline">
              Next →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </PageShell>
  );
}
