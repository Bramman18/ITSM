import type {
  ApplicationCategory,
  ApplicationCriticality,
  ApplicationStatus,
} from "@/modules/applications/service";

/** Labels shared by the application pages and form. Safe to use in client components. */

export const CATEGORY_LABELS: Record<ApplicationCategory, string> = {
  PRODUCTIVITY: "Productivity and collaboration",
  BUSINESS: "Business operations",
  FINANCE_HR: "Finance and HR",
  DEVELOPMENT: "Software development",
  INFRASTRUCTURE: "IT infrastructure",
  SECURITY: "Security",
  OTHER: "Other",
};

export const CRITICALITY_LABELS: Record<ApplicationCriticality, string> = {
  LOW: "Low",
  MEDIUM: "Medium",
  HIGH: "High",
  CRITICAL: "Critical",
};

export const STATUS_LABELS: Record<ApplicationStatus, string> = {
  ACTIVE: "Active",
  RETIRED: "Retired",
};

const GREY =
  "bg-zinc-100 text-zinc-700 ring-zinc-200 dark:bg-zinc-900 dark:text-zinc-300 dark:ring-zinc-800";
const GREEN =
  "bg-green-50 text-green-800 ring-green-200 dark:bg-green-950 dark:text-green-200 dark:ring-green-900";
const AMBER =
  "bg-amber-50 text-amber-800 ring-amber-200 dark:bg-amber-950 dark:text-amber-200 dark:ring-amber-900";
const RED =
  "bg-red-50 text-red-800 ring-red-200 dark:bg-red-950 dark:text-red-200 dark:ring-red-900";

function Badge({ style, children }: { style: string; children: string }) {
  return (
    <span
      className={`inline-flex rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap ring-1 ${style}`}
    >
      {children}
    </span>
  );
}

export const ApplicationStatusBadge = ({ status }: { status: ApplicationStatus }) => (
  <Badge style={status === "ACTIVE" ? GREEN : GREY}>{STATUS_LABELS[status]}</Badge>
);

export const CriticalityBadge = ({ level }: { level: ApplicationCriticality }) => (
  <Badge style={{ LOW: GREY, MEDIUM: GREY, HIGH: AMBER, CRITICAL: RED }[level]}>
    {CRITICALITY_LABELS[level]}
  </Badge>
);

export const NoOwnerBadge = () => <Badge style={AMBER}>No owner</Badge>;
