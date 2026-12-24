import type { ApprovalKind } from "@/modules/access-requests/rules";
import type { SwitchKey } from "@/modules/platform/features/catalogue";

/** Pure rules and shared types for access reviews. Safe to use in client components. */

export type ReviewStatus = "OPEN" | "CLOSED" | "CANCELLED";
export type ReviewDecision = "PENDING" | "KEEP" | "REMOVE" | "NOT_CONFIRMED" | "GONE";

export const REPEAT_MONTHS = [3, 6, 12] as const;
export const REVIEW_NAME_MAX = 100;

/** Who can be asked to confirm, given what the organisation has (US-214 criterion 1). */
export function reviewerKinds(on: ReadonlySet<SwitchKey>): ApprovalKind[] {
  return [
    ...(on.has("employees.reporting_lines") ? (["MANAGER"] as const) : []),
    ...(on.has("applications.owners") ? (["OWNER"] as const) : []),
    "ADMIN",
  ];
}

/** The same day `months` later, or the last day of that month when it is shorter. */
export function addMonths(date: Date, months: number): Date {
  const d = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months, 1));
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
  d.setUTCDate(Math.min(date.getUTCDate(), last));
  return d;
}

interface Repeating {
  id: string;
  name: string;
  status: ReviewStatus;
  reviewer: ApprovalKind;
  applicationId: string | null;
  repeatMonths: number | null;
  closedAt: Date | null;
}

/**
 * The reviews to repeat and when, soonest first. Only the newest review of the same
 * scope and kind of reviewer counts, and nothing is due while one is still open.
 * `reviews` must be ordered newest first.
 */
export function nextReviews(reviews: readonly Repeating[]) {
  const seen = new Set<string>();
  const next: { from: string; name: string; due: Date }[] = [];
  for (const r of reviews) {
    if (r.status === "CANCELLED") continue;
    const scope = `${r.reviewer}|${r.applicationId ?? ""}`;
    if (seen.has(scope)) continue;
    seen.add(scope);
    if (r.status === "CLOSED" && r.repeatMonths && r.closedAt)
      next.push({ from: r.id, name: r.name, due: addMonths(r.closedAt, r.repeatMonths) });
  }
  return next.sort((a, b) => a.due.getTime() - b.due.getTime());
}

/** Calendar dates travel as `YYYY-MM-DD` and are stored as midnight UTC. */
export const toDay = (d: Date) => d.toISOString().slice(0, 10);
export const fromDay = (day: string) => new Date(`${day}T00:00:00Z`);

export const isOverdue = (r: { status: ReviewStatus; dueDate: Date }, now: Date) =>
  r.status === "OPEN" && toDay(r.dueDate) < toDay(now);
