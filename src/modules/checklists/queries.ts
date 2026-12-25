import "server-only";
import type { Prisma } from "@/generated/prisma/client";
import { withTenant } from "@/server/db";
import { equipmentOf } from "@/modules/assets/queries";
import { licencesOf } from "@/modules/licences/queries";
import { TEAM_PERMISSION, subject, taskPeople } from "./people";
import type { ChecklistStatus, Team } from "./rules";

/** Reading checklists (US-219, US-220). Changes are in `service.ts`. */

export const CHECKLIST_PAGE_SIZE = 50;

const person = { id: true, firstName: true, lastName: true } as const;
const nameOf = (e: { firstName: string; lastName: string }) => `${e.firstName} ${e.lastName}`;

/** Open tasks this person is asked to do, soonest first. */
export async function myTasks(tenantId: string, userId: string) {
  return withTenant(tenantId, async (tx) => {
    const people = await taskPeople(tx, tenantId);
    const rows = await tx.checklistTask.findMany({
      where: {
        tenantId,
        state: "OPEN",
        checklist: { status: "OPEN" },
        // Only administrators are asked in place of others, so they need every task.
        ...(people.isAdministrator(userId)
          ? {}
          : {
              OR: [
                { team: { in: Object.keys(TEAM_PERMISSION) as Team[] } },
                {
                  checklist: { employee: { manager: { is: { membership: { is: { userId } } } } } },
                },
              ],
            }),
      },
      include: {
        checklist: {
          select: { id: true, kind: true, employee: { select: { ...person, ...subject } } },
        },
      },
      orderBy: [{ dueDate: "asc" }, { checklistId: "asc" }, { position: "asc" }],
    });
    return rows
      .filter((r) => people.for(r.team, r.checklist.employee).includes(userId))
      .map((r) => ({
        id: r.id,
        title: r.title,
        dueDate: r.dueDate,
        state: r.state,
        checklistId: r.checklist.id,
        kind: r.checklist.kind,
        employee: nameOf(r.checklist.employee),
      }));
  });
}

const summary = {
  employee: { select: person },
  tasks: { select: { state: true, dueDate: true } },
} as const satisfies Prisma.ChecklistInclude;

function toRow(c: Prisma.ChecklistGetPayload<{ include: typeof summary }>) {
  return {
    id: c.id,
    kind: c.kind,
    date: c.date,
    status: c.status,
    employee: { id: c.employee.id, name: nameOf(c.employee) },
    tasks: c.tasks.length,
    ready: c.tasks.filter((t) => t.state !== "OPEN").length,
    /** The next open task's due date. */
    nextDue: c.tasks
      .filter((t) => t.state === "OPEN")
      .reduce<Date | null>((min, t) => (!min || t.dueDate < min ? t.dueDate : min), null),
  };
}
export type ChecklistRow = ReturnType<typeof toRow>;

/** Every checklist, for people administrators. Callers must have checked `employee:manage`. */
export async function listChecklists(
  tenantId: string,
  filter: { ended: boolean; employeeId?: string; page?: number },
) {
  const statuses: ChecklistStatus[] = filter.ended ? ["DONE", "CANCELLED"] : ["OPEN"];
  const where = {
    tenantId,
    status: { in: statuses },
    ...(filter.employeeId ? { employeeId: filter.employeeId } : {}),
  };
  const page = Math.max(1, Math.min(filter.page ?? 1, 1000));
  return withTenant(tenantId, async (tx) => {
    const total = await tx.checklist.count({ where });
    const rows = await tx.checklist.findMany({
      where,
      include: summary,
      orderBy: filter.ended
        ? [{ closedAt: "desc" }, { id: "asc" }]
        : [{ date: "asc" }, { id: "asc" }],
      skip: (page - 1) * CHECKLIST_PAGE_SIZE,
      take: CHECKLIST_PAGE_SIZE,
    });
    return {
      total,
      page,
      pages: Math.max(1, Math.ceil(total / CHECKLIST_PAGE_SIZE)),
      checklists: rows.map(toRow),
    };
  });
}

/** One checklist; null when this person has nothing to do with it (US-220 criterion 6). */
export async function getChecklist(tenantId: string, input: { id: string; userId: string }) {
  return withTenant(tenantId, async (tx) => {
    const c = await tx.checklist.findFirst({
      where: { tenantId, id: input.id },
      include: {
        employee: {
          select: {
            ...person,
            status: true,
            ...subject,
            manager: { select: person },
            membership: { select: { userId: true, status: true } },
          },
        },
        startedBy: { select: { displayName: true } },
        tasks: {
          include: { decidedBy: { select: { displayName: true } } },
          orderBy: { position: "asc" },
        },
      },
    });
    if (!c) return null;
    const people = await taskPeople(tx, tenantId);
    const administrator = people.isAdministrator(input.userId);
    const own = c.employee.membership?.userId === input.userId;
    const mine = (team: Team) => people.for(team, c.employee).includes(input.userId);
    if (!administrator && !c.tasks.some((t) => mine(t.team))) return null;

    const access =
      c.kind === "LEAVE"
        ? await tx.accessRequest.findMany({
            where: { tenantId, employeeId: c.employeeId, provisioning: "PROVIDED" },
            select: { application: { select: { name: true } } },
            orderBy: { application: { name: "asc" } },
          })
        : [];
    const reports =
      c.kind === "LEAVE"
        ? await tx.employee.count({
            where: { tenantId, managerId: c.employeeId, status: { not: "EXITED" } },
          })
        : 0;
    const equipment = c.kind === "LEAVE" ? await equipmentOf(tx, tenantId, c.employeeId) : [];
    const licences = c.kind === "LEAVE" ? await licencesOf(tx, tenantId, c.employeeId) : [];
    return {
      ...toRow(c),
      administrator,
      own,
      createdAt: c.createdAt,
      startedBy: c.startedBy?.displayName ?? null,
      closedAt: c.closedAt,
      closedReason: c.closedReason,
      manager: c.employee.manager ? nameOf(c.employee.manager) : null,
      /** What Nexora still knows to be open for somebody who leaves. */
      stillOpen: {
        applications: access.map((a) => a.application.name),
        canSignIn: c.kind === "LEAVE" && c.employee.membership?.status === "ACTIVE",
        reports,
        equipment: equipment.map((a) => `${a.name} (${a.tag})`),
        licences: licences.map((l) => l.name),
      },
      items: c.tasks.map((t) => ({
        id: t.id,
        title: t.title,
        details: t.details,
        team: t.team,
        dueDate: t.dueDate,
        state: t.state,
        comment: t.comment,
        by: t.decidedBy?.displayName ?? null,
        at: t.decidedAt,
        mine: mine(t.team),
        canChange: !own && c.status !== "CANCELLED" && (administrator || mine(t.team)),
      })),
    };
  });
}
