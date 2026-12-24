import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import type { Tx } from "@/server/db";
import { tenantSwitches } from "@/modules/platform/features/service";
import type { PermissionKey } from "@/modules/platform/rbac/catalogue";
import type { ApprovalKind } from "./rules";

/**
 * Who may decide (US-212). Always worked out from the current managers, owners, roles
 * and memberships, so a change in the organisation takes effect on waiting requests.
 */

/** Members who can act now and hold every permission, through any of their roles. */
function ableMember(...permissions: PermissionKey[]): Prisma.MembershipWhereInput {
  return {
    status: "ACTIVE",
    user: { status: "ACTIVE" },
    AND: permissions.map((key) => ({
      roles: { some: { role: { permissions: { some: { permission: { key } } } } } },
    })),
  };
}

const ADMIN = ["access_request:approve", "access_request:provision"] as const;

/** People who run access: they decide when nobody else can, and may step in. */
export async function accessAdministrators(tx: Tx, tenantId: string): Promise<string[]> {
  const rows = await tx.membership.findMany({
    where: { tenantId, ...ableMember(...ADMIN) },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

export async function isAccessAdministrator(tx: Tx, tenantId: string, userId: string) {
  return (await tx.membership.count({ where: { tenantId, userId, ...ableMember(...ADMIN) } })) > 0;
}

export async function providers(tx: Tx, tenantId: string): Promise<string[]> {
  const rows = await tx.membership.findMany({
    where: { tenantId, ...ableMember("access_request:provision") },
    select: { userId: true },
  });
  return rows.map((r) => r.userId);
}

/** The employee's own accounts: the linked one and the one that sent the request. */
export function ownUserIds(r: {
  requestedById: string | null;
  employee: { membership: { userId: string } | null };
}): string[] {
  return [r.requestedById, r.employee.membership?.userId].filter((id): id is string => !!id);
}

/** What `approversFor` needs to know about a request. */
export const approvalContext = {
  requestedById: true,
  employee: { select: { managerId: true, membership: { select: { userId: true } } } },
  application: { select: { ownerId: true, backupOwnerId: true } },
} as const satisfies Prisma.AccessRequestSelect;
export type ApprovalContext = Prisma.AccessRequestGetPayload<{ select: typeof approvalContext }>;

/**
 * The manager, or the owners, who can decide this step now; never the employee
 * themself. Empty when nobody can, and then it is for an access administrator.
 */
export async function approversFor(
  tx: Tx,
  tenantId: string,
  kind: ApprovalKind,
  r: ApprovalContext,
): Promise<string[]> {
  if (kind === "ADMIN") return [];
  const on = await tenantSwitches(tx, tenantId);
  if (!on.has(SWITCH[kind])) return [];
  const ids = (
    kind === "MANAGER"
      ? [r.employee.managerId]
      : [r.application.ownerId, r.application.backupOwnerId]
  ).filter((id): id is string => id !== null);
  if (ids.length === 0) return [];
  const rows = await tx.membership.findMany({
    where: {
      tenantId,
      ...ableMember("access_request:approve"),
      employee: { is: { id: { in: ids }, status: { not: "EXITED" } } },
    },
    select: { userId: true },
  });
  const own = ownUserIds(r);
  return rows.map((m) => m.userId).filter((id) => !own.includes(id));
}

/**
 * Everyone who can approve now, by their employee record. For access reviews, which
 * work out the people for many records at once.
 */
export async function approversByEmployee(tx: Tx, tenantId: string): Promise<Map<string, string>> {
  const rows = await tx.membership.findMany({
    where: {
      tenantId,
      ...ableMember("access_request:approve"),
      employee: { is: { status: { not: "EXITED" } } },
    },
    select: { userId: true, employee: { select: { id: true } } },
  });
  return new Map(rows.map((m) => [m.employee!.id, m.userId]));
}

export const SWITCH = {
  MANAGER: "access_requests.manager_approval",
  OWNER: "access_requests.owner_approval",
} as const;
