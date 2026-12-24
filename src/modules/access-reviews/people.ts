import "server-only";
import type { Tx } from "@/server/db";
import {
  approversByEmployee,
  ownUserIds,
  type ApprovalContext,
} from "@/modules/access-requests/people";
import type { ApprovalKind } from "@/modules/access-requests/rules";
import { tenantSwitches } from "@/modules/platform/features/service";
import { reviewerKinds } from "./rules";

/**
 * Who confirms each access (US-215): the current manager or owners who can approve,
 * never the employee themself. The result is empty when nobody can, and then it is for
 * an access administrator. Loads everybody once, because a review has many records.
 */
export async function reviewerFinder(tx: Tx, tenantId: string) {
  const approvers = await approversByEmployee(tx, tenantId);
  const kinds = reviewerKinds(await tenantSwitches(tx, tenantId));
  return (kind: ApprovalKind, access: ApprovalContext): string[] => {
    if (kind === "ADMIN" || !kinds.includes(kind)) return [];
    const own = ownUserIds(access);
    const employees =
      kind === "MANAGER"
        ? [access.employee.managerId]
        : [access.application.ownerId, access.application.backupOwnerId];
    const users = employees.map((id) => (id ? approvers.get(id) : undefined));
    return [...new Set(users)].filter((id): id is string => !!id && !own.includes(id));
  };
}
