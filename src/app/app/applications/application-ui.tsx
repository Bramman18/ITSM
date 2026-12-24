import { Badge } from "@/components/badge";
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

export const ApplicationStatusBadge = ({ status }: { status: ApplicationStatus }) => (
  <Badge tone={status === "ACTIVE" ? "green" : "grey"}>{STATUS_LABELS[status]}</Badge>
);

export const CriticalityBadge = ({ level }: { level: ApplicationCriticality }) => (
  <Badge tone={({ LOW: "grey", MEDIUM: "grey", HIGH: "amber", CRITICAL: "red" } as const)[level]}>
    {CRITICALITY_LABELS[level]}
  </Badge>
);

export const NoOwnerBadge = () => <Badge tone="amber">No owner</Badge>;
