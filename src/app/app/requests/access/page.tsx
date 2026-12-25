import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, secondaryLinkClass } from "@/components/page-shell";
import { TabLinks } from "@/components/tab-links";
import { LOADING } from "@/components/record-view";
import { ACCESS_VIEWS, accessList, type AccessView } from "@/modules/access-requests/queries";
import { Alert } from "@/components/ui";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { RequestTable, RequestTabs } from "../request-ui";

export const metadata: Metadata = { title: "Give and remove access" };

/** Query-string filters; anything malformed is ignored rather than causing an error. */
const Query = z.object({
  view: z.enum(ACCESS_VIEWS).catch("give"),
  q: z.string().max(100).optional().catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

const EMPTY: Record<AccessView, string> = {
  give: "No approved requests are waiting to be set up.",
  remove: "Nobody who has left still has access, and no retired application is in use.",
  current: "No access has been recorded yet.",
  all: "No requests yet.",
};

export default function AccessPage(props: PageProps<"/app/requests/access">) {
  return (
    <Suspense fallback={LOADING}>
      <Access {...props} />
    </Suspense>
  );
}

async function Access({ searchParams }: PageProps<"/app/requests/access">) {
  const user = await requirePageAccess("/app/requests/access");
  const raw = await searchParams;
  const f = Query.parse({ view: first(raw.view), q: first(raw.q), page: first(raw.page) });
  const imported = Number(first(raw.imported));
  const result = await accessList(user.tenant.id, f);

  const href = (view: AccessView, page?: number) => {
    const params = new URLSearchParams({ view });
    if (f.q) params.set("q", f.q);
    if (page) params.set("page", String(page));
    return `/app/requests/access?${params}`;
  };
  const labels: Record<AccessView, string> = {
    give: `To give (${result.counts.give})`,
    remove: `To remove (${result.counts.remove})`,
    current: "Who has access",
    all: "All requests",
  };

  return (
    <PageShell
      title="Access requests"
      actions={
        hasFeature(user, "access_requests.import") &&
        hasPermissions(user, "access_request:approve", "access_request:provision") ? (
          <Link href="/app/requests/access/import" className={secondaryLinkClass}>
            Import existing access
          </Link>
        ) : null
      }
    >
      <RequestTabs user={user} active="/app/requests/access" />
      <TabLinks
        label="Lists"
        tabs={ACCESS_VIEWS.map((v) => ({ href: href(v), label: labels[v] }))}
        active={href(f.view)}
      />
      {imported > 0 ? (
        <Alert tone="info">
          {imported === 1
            ? "1 record of existing access was added."
            : `${imported} records of existing access were added.`}
        </Alert>
      ) : null}
      <form
        method="get"
        role="search"
        aria-label="Find requests"
        className="flex flex-wrap items-end gap-3 text-sm"
      >
        <input type="hidden" name="view" value={f.view} />
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          <span className="font-medium">Search</span>
          <input
            name="q"
            defaultValue={f.q}
            placeholder="Employee or application"
            className="rounded-md border border-zinc-300 px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950"
          />
        </label>
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-4 py-2 font-medium hover:border-blue-600 dark:border-zinc-700"
        >
          Find
        </button>
        {f.q ? (
          <Link
            href={`/app/requests/access?view=${f.view}`}
            className="py-2 text-blue-600 hover:underline"
          >
            Clear
          </Link>
        ) : null}
      </form>
      <RequestTable
        requests={result.requests}
        empty={f.q ? "No requests match this search." : EMPTY[f.view]}
      />
      {result.pages > 1 ? (
        <nav aria-label="Pages" className="flex items-center gap-4 text-sm">
          {result.page > 1 ? (
            <Link href={href(f.view, result.page - 1)} className="text-blue-600 hover:underline">
              ← Previous
            </Link>
          ) : null}
          <span className="text-zinc-500">
            Page {result.page} of {result.pages}
          </span>
          {result.page < result.pages ? (
            <Link href={href(f.view, result.page + 1)} className="text-blue-600 hover:underline">
              Next →
            </Link>
          ) : null}
        </nav>
      ) : null}
    </PageShell>
  );
}
