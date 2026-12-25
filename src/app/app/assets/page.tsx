import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, primaryLinkClass, secondaryLinkClass } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { Alert } from "@/components/ui";
import { ASSET_VIEWS, listAssets } from "@/modules/assets/queries";
import {
  ASSET_CATEGORIES,
  ASSET_STATUSES,
  CATEGORY_LABELS,
  STATUS_LABELS,
  WARRANTY_SOON_DAYS,
} from "@/modules/assets/rules";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { AssetStatusBadge, LeftBadge } from "./asset-ui";

export const metadata: Metadata = { title: "Assets" };

/** Query-string filters; anything malformed is ignored rather than causing an error. */
const Query = z.object({
  q: z.string().max(100).optional().catch(undefined),
  status: z
    .enum([...ASSET_STATUSES, "all"])
    .optional()
    .catch(undefined),
  category: z.enum(ASSET_CATEGORIES).optional().catch(undefined),
  view: z.enum(ASSET_VIEWS).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;
const control = "rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950";

export default function AssetsPage(props: PageProps<"/app/assets">) {
  return (
    <Suspense fallback={LOADING}>
      <Assets {...props} />
    </Suspense>
  );
}

async function Assets({ searchParams }: PageProps<"/app/assets">) {
  const user = await requirePageAccess("/app/assets");
  const raw = await searchParams;
  const f = Query.parse({
    q: first(raw.q),
    status: first(raw.status),
    category: first(raw.category),
    view: first(raw.view),
    page: first(raw.page),
  });
  const result = await listAssets(user.tenant.id, f);
  const imported = Number(first(raw.imported));
  const canManage = hasPermissions(user, "asset:manage");
  const showPeople = hasFeature(user, "assets.assignments");
  const linkPeople = hasPermissions(user, "employee:read");
  const filtered = Boolean(f.q || f.status || f.category || f.view);
  const views = [
    ...(showPeople ? [{ value: "leavers", label: "With people who left" }] : []),
    ...(hasFeature(user, "assets.purchases")
      ? [{ value: "warranty", label: `Warranty ends within ${WARRANTY_SOON_DAYS} days` }]
      : []),
  ];

  const pageHref = (page: number) => {
    const params = new URLSearchParams({ page: String(page) });
    for (const key of ["q", "status", "category", "view"] as const)
      if (f[key]) params.set(key, f[key]);
    return `/app/assets?${params}`;
  };

  return (
    <PageShell
      title="Assets"
      actions={
        <div className="flex flex-wrap justify-end gap-3">
          {hasFeature(user, "assets.licences") ? (
            <Link href="/app/assets/licences" className={secondaryLinkClass}>
              Software licences
            </Link>
          ) : null}
          {canManage && hasFeature(user, "assets.import") ? (
            <Link href="/app/assets/import" className={secondaryLinkClass}>
              Import
            </Link>
          ) : null}
          {canManage ? (
            <Link href="/app/assets/new" className={primaryLinkClass}>
              Add asset
            </Link>
          ) : null}
        </div>
      }
    >
      {imported > 0 ? (
        <Alert tone="info">
          {imported === 1 ? "1 asset was added." : `${imported} assets were added.`}
        </Alert>
      ) : null}
      <form
        method="get"
        role="search"
        aria-label="Find assets"
        className="flex flex-wrap items-end gap-3 text-sm"
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          <span className="font-medium">Search</span>
          <input
            name="q"
            defaultValue={f.q}
            placeholder={
              showPeople ? "Tag, serial number, model or employee" : "Tag, serial number or model"
            }
            className={control}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Category</span>
          <select name="category" defaultValue={f.category ?? ""} className={control}>
            <option value="">All categories</option>
            {ASSET_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Status</span>
          <select name="status" defaultValue={f.status ?? ""} className={control}>
            <option value="">All except retired</option>
            {ASSET_STATUSES.map((s) => (
              <option key={s} value={s}>
                {STATUS_LABELS[s]}
              </option>
            ))}
            <option value="all">All</option>
          </select>
        </label>
        {views.length > 0 ? (
          <label className="flex flex-col gap-1">
            <span className="font-medium">Show</span>
            <select name="view" defaultValue={f.view ?? ""} className={control}>
              <option value="">Everything</option>
              {views.map((v) => (
                <option key={v.value} value={v.value}>
                  {v.label}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-4 py-2 font-medium hover:border-blue-600 dark:border-zinc-700"
        >
          Find
        </button>
        {filtered ? (
          <Link href="/app/assets" className="py-2 text-blue-600 hover:underline">
            Clear
          </Link>
        ) : null}
      </form>

      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {result.total} {result.total === 1 ? "asset" : "assets"}
        {filtered ? " found" : ` in ${user.tenant.name}`}.
      </p>

      {result.assets.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
          {filtered
            ? "No assets match these filters."
            : canManage
              ? "No assets yet. Use “Add asset” for the first one, or “Import” for a whole list."
              : "No assets have been recorded yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">Tag</th>
                <th className="px-4 py-3 font-medium">Equipment</th>
                {showPeople ? <th className="px-4 py-3 font-medium">Employee</th> : null}
                <th className="px-4 py-3 font-medium">Location</th>
                <th className="px-4 py-3 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {result.assets.map((a) => (
                <tr key={a.id}>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <Link
                      href={`/app/assets/${a.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {a.tag}
                    </Link>
                  </td>
                  <td className="px-4 py-3">
                    {CATEGORY_LABELS[a.category]}
                    {a.name ? <div className="text-xs text-zinc-500">{a.name}</div> : null}
                  </td>
                  {showPeople ? (
                    <td className="px-4 py-3">
                      {a.holder ? (
                        <span className="flex flex-wrap items-center gap-2">
                          {linkPeople ? (
                            <Link
                              href={`/app/employees/${a.holder.id}`}
                              className="text-blue-600 hover:underline"
                            >
                              {a.holder.name}
                            </Link>
                          ) : (
                            a.holder.name
                          )}
                          {a.holder.left ? <LeftBadge /> : null}
                        </span>
                      ) : (
                        "—"
                      )}
                    </td>
                  ) : null}
                  <td className="px-4 py-3">{a.location ?? "—"}</td>
                  <td className="px-4 py-3">
                    <AssetStatusBadge status={a.status} />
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
