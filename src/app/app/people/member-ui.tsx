import type { MemberState } from "@/modules/platform/users/service";

const STYLES: Record<MemberState, string> = {
  active:
    "bg-green-50 text-green-800 ring-green-200 dark:bg-green-950 dark:text-green-200 dark:ring-green-900",
  pending:
    "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-900",
  suspended:
    "bg-red-50 text-red-800 ring-red-200 dark:bg-red-950 dark:text-red-200 dark:ring-red-900",
};

const LABELS: Record<MemberState, string> = {
  active: "Active",
  pending: "Invitation pending",
  suspended: "Suspended",
};

export function MemberStateBadge({ state }: { state: MemberState }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ${STYLES[state]}`}
    >
      {LABELS[state]}
    </span>
  );
}
