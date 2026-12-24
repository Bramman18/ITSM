import { Badge, type Tone } from "@/components/badge";
import type { ReviewDecision, ReviewStatus } from "@/modules/access-reviews/rules";
import type { ApprovalKind } from "@/modules/access-requests/rules";

/** Labels and badges shared by the access review pages. */

export const REVIEWER_LABELS: Record<ApprovalKind, string> = {
  MANAGER: "Each employee's manager",
  OWNER: "Each application's owner or backup owner",
  ADMIN: "Access administrators",
};

const DECISIONS: Record<ReviewDecision, [Tone, string]> = {
  PENDING: ["amber", "Undecided"],
  KEEP: ["green", "Keep"],
  REMOVE: ["red", "Remove"],
  NOT_CONFIRMED: ["red", "Not confirmed"],
  GONE: ["grey", "Already removed"],
};

export function DecisionBadge({ decision }: { decision: ReviewDecision }) {
  const [tone, label] = DECISIONS[decision];
  return <Badge tone={tone}>{label}</Badge>;
}

export function ReviewBadge({ status, overdue }: { status: ReviewStatus; overdue: boolean }) {
  if (overdue) return <Badge tone="red">Overdue</Badge>;
  if (status === "OPEN") return <Badge tone="amber">Open</Badge>;
  return <Badge tone="grey">{status === "CLOSED" ? "Closed" : "Cancelled"}</Badge>;
}
