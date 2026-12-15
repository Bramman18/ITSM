import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { z } from "zod";
import { PageShell, formatDateTime } from "@/components/page-shell";
import { requireTenantPermission } from "@/modules/platform/auth/current";
import {
  SYSTEM_ACTOR,
  auditFilterOptions,
  searchAuditEvents,
  type AuditFilters,
} from "@/modules/platform/audit/query";
import { actionLabel, areaLabel, describeMetadata, recordHref } from "./describe";

export const metadata: Metadata = { title: "Audit log" };

const LOADING = (
  <main className="mx-auto w-full max-w-5xl px-6 py-10 text-sm text-zinc-500">Loading…</main>
);

/** Query-string values; anything malformed is ignored rather than causing an error. */
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Query = z.object({
  from: day.optional().catch(undefined),
  to: day.optional().catch(undefined),
  actor: z
    .union([z.uuid(), z.literal(SYSTEM_ACTOR)])
    .optional()
    .catch(undefined),
  action: z
    .string()
    .regex(/^[a-z_]+\.([a-z_]+|\*)$/)
    .optional()
    .catch(undefined),
  entityType: z
    .string()
    .regex(/^[A-Za-z]{1,40}$/)
    .optional()
    .catch(undefined),
  entityId: z
    .string()
    .regex(/^[\w-]{1,64}$/)
    .optional()
    .catch(undefined),
  page: z.coerce.number().int().min(1).optional().catch(undefined),
});

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) || undefined;

export default function AuditPage(props: PageProps<"/app/audit">) {
  return (
    <Suspense fallback={LOADING}>
      <Audit {...props} />
    </Suspense>
  );
}

async function Audit({ searchParams }: PageProps<"/app/audit">) {
  const user = await requireTenantPermission("audit:read");
  const raw = await searchParams;
  const { page, ...filters } = Query.parse(
    Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, first(v)])),
  );

  const [result, options] = await Promise.all([
    searchAuditEvents(user.tenant.id, filters, page),
    auditFilterOptions(user.tenant.id),
  ]);
  const filtered = Object.values(filters).some(Boolean);
  const hrefFor = (changes: Partial<AuditFilters & { page: number }>) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries({ ...filters, ...changes })) {
      if (v !== undefined && v !== "" && !(k === "page" && v === 1)) params.set(k, String(v));
    }
    const qs = params.toString();
    return qs ? `/app/audit?${qs}` : "/app/audit";
  };

  return (
    <PageShell title="Audit log">
      <p className="-mt-3 text-sm text-zinc-600 dark:text-zinc-400">
        Everything recorded for {user.tenant.name}. Times are in UTC. Entries cannot be changed or
        deleted.
      </p>

      <FilterForm filters={filters} options={options} filtered={filtered} />

      {filters.entityId ? (
        <p className="text-sm">
          Showing one record ({filters.entityType ?? "record"} {filters.entityId.slice(0, 8)}…).{" "}
          <Link
            href={hrefFor({ entityId: undefined, page: 1 })}
            className="text-blue-600 hover:underline"
          >
            Show all records
          </Link>
        </p>
      ) : null}

      {result.events.length === 0 ? (
        <p className="text-sm text-zinc-500">
          {filtered ? "No entries match these filters." : "No entries yet."}
        </p>
      ) : (
        <div className="overflow-x-auto rounded-lg border border-zinc-200 dark:border-zinc-800">
          <table className="w-full text-left text-sm">
            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase dark:bg-zinc-900">
              <tr>
                <th className="px-4 py-3 font-medium whitespace-nowrap">When (UTC)</th>
                <th className="px-4 py-3 font-medium">Who</th>
                <th className="px-4 py-3 font-medium">What</th>
                <th className="px-4 py-3 font-medium">Record</th>
                <th className="px-4 py-3 font-medium">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-200 align-top dark:divide-zinc-800">
              {result.events.map((e) => {
                const open = recordHref(e.entityType, e.entityId);
                return (
                  <tr key={e.id}>
                    <td className="px-4 py-3 whitespace-nowrap text-zinc-600 dark:text-zinc-400">
                      {formatDateTime(e.at).replace(" UTC", "")}
                    </td>
                    <td className="px-4 py-3">
                      {e.actor ? (
                        <>
                          <p>{e.actor.name}</p>
                          <p className="text-xs text-zinc-500">{e.actor.email}</p>
                        </>
                      ) : (
                        <span className="text-zinc-500">System</span>
                      )}
                      {e.ipAddress ? (
                        <p className="text-xs text-zinc-500">IP {e.ipAddress}</p>
                      ) : null}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{actionLabel(e.action)}</p>
                      <p className="font-mono text-xs text-zinc-500">{e.action}</p>
                    </td>
                    <td className="px-4 py-3">
                      {e.entityType ? (
                        <div className="flex flex-col gap-0.5">
                          <span>{e.entityType}</span>
                          {e.entityId ? (
                            <span className="flex gap-2 text-xs">
                              <Link
                                href={hrefFor({
                                  entityType: e.entityType,
                                  entityId: e.entityId,
                                  page: 1,
                                })}
                                className="text-blue-600 hover:underline"
                                title="Show every entry for this record"
                              >
                                History
                              </Link>
                              {open ? (
                                <Link href={open} className="text-blue-600 hover:underline">
                                  Open
                                </Link>
                              ) : null}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-zinc-500">—</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <ul className="flex flex-col gap-0.5 text-xs break-words text-zinc-700 dark:text-zinc-300">
                        {describeMetadata(e.metadata).map((line, i) => (
                          <li key={i}>{line}</li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <nav aria-label="Pages" className="flex items-center justify-between text-sm">
        {result.page > 1 ? (
          <Link href={hrefFor({ page: result.page - 1 })} className="text-blue-600 hover:underline">
            ← Newer
          </Link>
        ) : (
          <span />
        )}
        <span className="text-zinc-500">Page {result.page}</span>
        {result.hasOlder ? (
          <Link href={hrefFor({ page: result.page + 1 })} className="text-blue-600 hover:underline">
            Older →
          </Link>
        ) : (
          <span />
        )}
      </nav>
    </PageShell>
  );
}

const control =
  "rounded-md border border-zinc-300 bg-transparent px-3 py-2 outline-none focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-zinc-700 dark:bg-zinc-950";

function FilterForm({
  filters,
  options,
  filtered,
}: {
  filters: AuditFilters;
  options: Awaited<ReturnType<typeof auditFilterOptions>>;
  filtered: boolean;
}) {
  // Group actions by area ("auth", "user", …) and offer each whole area as well.
  const areas = new Map<string, string[]>();
  for (const a of options.actions) {
    const area = a.split(".")[0];
    areas.set(area, [...(areas.get(area) ?? []), a]);
  }

  return (
    // A plain GET form: filters live in the URL, so a search can be bookmarked or shared.
    <form
      method="get"
      action="/app/audit"
      className="grid gap-4 rounded-lg border border-zinc-200 p-4 text-sm sm:grid-cols-2 lg:grid-cols-6 dark:border-zinc-800"
    >
      <label className="flex flex-col gap-1">
        <span className="font-medium">From</span>
        <input type="date" name="from" defaultValue={filters.from} className={control} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-medium">To</span>
        <input type="date" name="to" defaultValue={filters.to} className={control} />
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-medium">Who</span>
        <select name="actor" defaultValue={filters.actor ?? ""} className={control}>
          <option value="">Anyone</option>
          {options.hasSystemEvents ? <option value={SYSTEM_ACTOR}>System</option> : null}
          {options.actors.map((a) => (
            <option key={a.id} value={a.id}>
              {a.displayName} ({a.email})
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-medium">What</span>
        <select name="action" defaultValue={filters.action ?? ""} className={control}>
          <option value="">Any action</option>
          {[...areas].map(([area, actions]) => (
            <optgroup key={area} label={areaLabel(area)}>
              <option value={`${area}.*`}>All: {areaLabel(area)}</option>
              {actions.map((a) => (
                <option key={a} value={a}>
                  {actionLabel(a)}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1">
        <span className="font-medium">Record type</span>
        <select name="entityType" defaultValue={filters.entityType ?? ""} className={control}>
          <option value="">Any</option>
          {options.entityTypes.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </label>
      {filters.entityId ? <input type="hidden" name="entityId" value={filters.entityId} /> : null}
      <div className="flex items-end gap-3">
        <button
          type="submit"
          className="rounded-md bg-blue-600 px-4 py-2 font-medium text-white hover:bg-blue-700"
        >
          Apply
        </button>
        {filtered ? (
          <Link href="/app/audit" className="py-2 text-blue-600 hover:underline">
            Clear
          </Link>
        ) : null}
      </div>
    </form>
  );
}
