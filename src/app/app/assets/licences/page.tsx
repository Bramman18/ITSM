import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, primaryLinkClass } from "@/components/page-shell";
import { LOADING } from "@/components/record-view";
import { listLicences } from "@/modules/licences/queries";
import {
  ENDING_SOON_DAYS,
  LICENCE_VIEWS,
  TYPE_LABELS,
  seatsText,
  type LicenceView,
} from "@/modules/licences/rules";
import { hasFeature, hasPermissions, requirePageAccess } from "@/modules/platform/auth/current";
import { LicenceBadges } from "./licence-ui";

export const metadata: Metadata = { title: "Software licences" };

const VIEWS: Record<LicenceView, string> = {
  ending: `Ends within ${ENDING_SOON_DAYS} days`,
  over: "More used than bought",
  leavers: "With people who left",
  ended: "Ended",
};
/** These need to know who uses a licence. */
const PEOPLE_VIEWS: readonly LicenceView[] = ["over", "leavers"];

const Query = z.object({
  q: z.string().max(100).optional().catch(undefined),
  view: z.enum(LICENCE_VIEWS).optional().catch(undefined),
});

const control =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700 dark:bg-zinc-950";

export default function LicencesPage(props: PageProps<"/app/assets/licences">) {
  return (
    <Suspense fallback={LOADING}>
      <Licences {...props} />
    </Suspense>
  );
}

async function Licences({ searchParams }: PageProps<"/app/assets/licences">) {
  const user = await requirePageAccess("/app/assets/licences");
  if (!hasFeature(user, "assets.licences")) notFound();
  const f = Query.parse(await searchParams);
  const licences = await listLicences(user.tenant.id, f);
  const canManage = hasPermissions(user, "asset:manage");
  const showPeople = hasFeature(user, "assets.licence_people");
  const filtered = Boolean(f.q || f.view);

  return (
    <PageShell
      title="Software licences"
      back={{ href: "/app/assets", label: "Assets" }}
      actions={
        canManage ? (
          <Link href="/app/assets/licences/new" className={primaryLinkClass}>
            Add licence
          </Link>
        ) : null
      }
    >
      <form
        method="get"
        role="search"
        aria-label="Find licences"
        className="flex flex-wrap items-end gap-3 text-sm"
      >
        <label className="flex min-w-56 flex-1 flex-col gap-1">
          <span className="font-medium">Search</span>
          <input
            name="q"
            defaultValue={f.q}
            placeholder="Application or licence"
            className={control}
          />
        </label>
        <label className="flex flex-col gap-1">
          <span className="font-medium">Show</span>
          <select name="view" defaultValue={f.view ?? ""} className={control}>
            <option value="">All except ended</option>
            {LICENCE_VIEWS.filter((v) => showPeople || !PEOPLE_VIEWS.includes(v)).map((v) => (
              <option key={v} value={v}>
                {VIEWS[v]}
              </option>
            ))}
          </select>
        </label>
        <button
          type="submit"
          className="rounded-md border border-zinc-300 px-4 py-2 font-medium hover:border-blue-600 dark:border-zinc-700"
        >
          Find
        </button>
        {filtered ? (
          <Link href="/app/assets/licences" className="py-2 text-blue-600 hover:underline">
            Clear
          </Link>
        ) : null}
      </form>

      {licences.length === 0 ? (
        <p className="rounded-lg border border-dashed border-zinc-300 p-6 text-sm text-zinc-500 dark:border-zinc-700">
          {filtered
            ? "No licences match these filters."
            : canManage
              ? "No licences yet. Use “Add licence” to record the first one."
              : "No licences have been recorded yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium">Licence</th>
                <th className="px-4 py-3 font-medium">Seats</th>
                <th className="px-4 py-3 font-medium">Ends or renews</th>
                <th className="px-4 py-3 font-medium">Attention</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 dark:divide-zinc-800">
              {licences.map((l) => (
                <tr key={l.id}>
                  <td className="px-4 py-3">
                    <Link
                      href={`/app/assets/licences/${l.id}`}
                      className="font-medium text-blue-600 hover:underline"
                    >
                      {l.application.name}: {l.name}
                    </Link>
                    <div className="text-xs text-zinc-500">{TYPE_LABELS[l.type]}</div>
                  </td>
                  <td className="px-4 py-3">{seatsText(l.seats, l.used)}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{l.endDate ?? "—"}</td>
                  <td className="px-4 py-3">
                    <LicenceBadges {...l} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </PageShell>
  );
}
