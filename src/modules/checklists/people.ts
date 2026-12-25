import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { tenantSwitches } from "@/modules/platform/features/service";
import type { PermissionKey } from "@/modules/platform/rbac/catalogue";
import { ableMember } from "@/modules/platform/rbac/members";
import type { Tx } from "@/server/db";
import type { Team } from "./rules";

/**
 * Who does a task (US-220). Always worked out from the current managers, roles and
 * memberships, so a new manager or colleague sees open tasks at once.
 */

export const TEAM_PERMISSION = {
  HR: "employee:manage",
  IT: "asset:manage",
  ACCESS: "access_request:provision",
} as const satisfies Record<Exclude<Team, "MANAGER">, PermissionKey>;

/** What the finder needs to know about the employee a checklist is about. */
export const subject = {
  managerId: true,
  membership: { select: { userId: true } },
} as const satisfies Prisma.EmployeeSelect;
type Subject = Prisma.EmployeeGetPayload<{ select: typeof subject }>;

export async function taskPeople(tx: Tx, tenantId: string) {
  // `employee:read` opens the pages, so nobody is given a task they cannot see.
  const members = async (...permissions: PermissionKey[]) =>
    tx.membership.findMany({
      where: { tenantId, ...ableMember("employee:read", ...permissions) },
      select: { userId: true, employee: { select: { id: true, status: true } } },
    });
  const ids = async (team: Exclude<Team, "MANAGER">) =>
    (await members(TEAM_PERMISSION[team])).map((m) => m.userId);
  const teams = { HR: await ids("HR"), IT: await ids("IT"), ACCESS: await ids("ACCESS") };
  const managers = new Map<string, string>();
  if ((await tenantSwitches(tx, tenantId)).has("employees.reporting_lines"))
    for (const m of await members())
      if (m.employee && m.employee.status !== "EXITED") managers.set(m.employee.id, m.userId);

  return {
    /** Never the employee themself; people administrators when nobody else can. */
    for(team: Team, employee: Subject): string[] {
      const others = (ids: string[]) => ids.filter((id) => id !== employee.membership?.userId);
      const manager = employee.managerId ? managers.get(employee.managerId) : undefined;
      const people = others(team === "MANAGER" ? (manager ? [manager] : []) : teams[team]);
      return people.length > 0 ? people : others(teams.HR);
    },
    isAdministrator: (userId: string) => teams.HR.includes(userId),
  };
}
