import type { ReactNode } from "react";
import { formatDateTime } from "@/components/page-shell";
import type { HistoryEntry } from "@/modules/platform/audit/query";

/** Pieces shared by record pages (departments, locations, employees): details and history. */

const ACTION_LABELS: Record<string, string> = {
  "organisation.updated": "Profile updated",
  "asset.holder.updated": "Handed over",
  "asset.status.updated": "Status changed",
  "licence.people.updated": "People changed",
};

function actionLabel(action: string) {
  if (ACTION_LABELS[action]) return ACTION_LABELS[action];
  if (action.endsWith(".created")) return "Created";
  if (action.endsWith(".updated")) return "Changed";
  return action;
}

/**
 * Change history from the audit log. `labels` names the fields; `show` turns a stored
 * value into text (e.g. a country code into its name, a department id into its name).
 */
export function HistoryList({
  entries,
  labels,
  show = (_field, value) => value,
}: {
  entries: HistoryEntry[];
  labels: Record<string, string>;
  show?: (field: string, value: string) => string;
}) {
  const text = (field: string, value: unknown) =>
    value === null || value === undefined || value === "" ? "—" : show(field, String(value));

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-sm font-semibold">History</h2>
      {entries.length === 0 ? (
        <p className="text-sm text-zinc-500">No changes recorded.</p>
      ) : (
        <ul className="flex flex-col gap-3 text-sm">
          {entries.map((h) => {
            const before = (h.metadata.before ?? {}) as Record<string, unknown>;
            const after = (h.metadata.after ?? {}) as Record<string, unknown>;
            const changed = h.action.endsWith(".updated") ? Object.keys(after) : [];
            return (
              <li key={h.id} className="flex flex-col gap-1 text-zinc-700 dark:text-zinc-300">
                <div className="flex flex-wrap gap-x-3">
                  <span className="text-zinc-500">{formatDateTime(h.at)}</span>
                  <span className="font-medium">{actionLabel(h.action)}</span>
                  <span className="text-zinc-500">by {h.actorEmail}</span>
                </div>
                {changed.length > 0 ? (
                  <ul className="ml-4 list-disc text-zinc-600 dark:text-zinc-400">
                    {changed.map((field) => (
                      <li key={field}>
                        {labels[field] ?? field}: {text(field, before[field])} →{" "}
                        {text(field, after[field])}
                      </li>
                    ))}
                  </ul>
                ) : null}
                {typeof h.metadata.note === "string" ? (
                  <span className="ml-4 text-zinc-600 dark:text-zinc-400">“{h.metadata.note}”</span>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

export function DetailGrid({ children }: { children: ReactNode }) {
  return (
    <section className="bg-surface grid gap-4 rounded-lg border border-zinc-200 p-5 text-sm sm:grid-cols-2 dark:border-zinc-800">
      {children}
    </section>
  );
}

export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1">
      <span className="text-xs text-zinc-500 uppercase">{label}</span>
      <span>{children || "—"}</span>
    </div>
  );
}

export const LOADING = (
  <main className="mx-auto w-full max-w-5xl px-6 py-10 text-sm text-zinc-500">Loading…</main>
);
