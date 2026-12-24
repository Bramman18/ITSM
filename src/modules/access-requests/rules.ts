import type { SwitchKey } from "@/modules/platform/features/catalogue";

/** Pure rules and shared types for access requests. Safe to use in client components. */

export type ApprovalKind = "MANAGER" | "OWNER" | "ADMIN";
export type RequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";
export type Provisioning = "NONE" | "TO_DO" | "PROVIDED" | "REMOVED";

export interface AccessPolicy {
  requestable: boolean;
  managerApproval: boolean;
  ownerApproval: boolean;
}
export const POLICY_FIELDS = ["requestable", "managerApproval", "ownerApproval"] as const;

/**
 * The approvals a new request needs, in order (US-210, US-212). Approvals the
 * organisation does not have are left out; an access administrator approves when
 * nothing else applies, so a person always decides.
 */
export function approvalSteps(policy: AccessPolicy, on: ReadonlySet<SwitchKey>): ApprovalKind[] {
  const steps: ApprovalKind[] = [];
  if (policy.managerApproval && on.has("access_requests.manager_approval")) steps.push("MANAGER");
  if (policy.ownerApproval && on.has("access_requests.owner_approval")) steps.push("OWNER");
  return steps.length > 0 ? steps : ["ADMIN"];
}

/** Still being approved or carried out: it can be cancelled. */
export const isOpen = (r: { status: RequestStatus; provisioning: Provisioning }) =>
  r.status === "PENDING" || r.provisioning === "TO_DO";

export const REASON_MIN = 5;
export const TEXT_MAX = 500;
