import "server-only";
import { writeAudit, writeAudits, type Actor } from "@/modules/platform/audit/audit";
import { tenantSwitches } from "@/modules/platform/features/service";
import { notify } from "@/modules/platform/notifications/service";
import { withTenant, type Tx } from "@/server/db";
import { subject, taskPeople } from "./people";
import { tasksFor } from "./templates";
import {
  RECENT_DAYS,
  addDays,
  fromDay,
  planTasks,
  toDay,
  type ChecklistKind,
  type TaskState,
} from "./rules";

/**
 * Checklists for joining, changing job and leaving (US-219, US-220): starting, doing
 * tasks and cancelling. Reading is in `queries.ts`, the tasks to start with in
 * `templates.ts`.
 *
 * Callers must have checked the permission of the action; who may do which task is
 * checked here. Changes lock the tenant row, like employee changes do. A checklist only
 * records what people did: it never changes accounts or access itself.
 */

export type ChecklistError =
  | "feature_off"
  | "not_found"
  | "employee_left"
  | "already_open"
  | "date_out_of_range"
  | "cancelled"
  | "ended"
  | "own_checklist"
  | "changed_meanwhile"
  | "comment_required";

type Result<T = object> = ({ ok: true } & T) | { ok: false; error: ChecklistError };

class Refused extends Error {
  constructor(readonly code: ChecklistError) {
    super(code);
  }
}

/** Run a change under the tenant lock; expected problems become typed results. */
async function change<T>(tenantId: string, work: (tx: Tx) => Promise<T>): Promise<Result<T>> {
  try {
    return await withTenant(tenantId, async (tx) => {
      await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${tenantId}::uuid FOR UPDATE`;
      if (!(await tenantSwitches(tx, tenantId)).has("employees.checklists"))
        throw new Refused("feature_off");
      return { ok: true, ...(await work(tx)) };
    });
  } catch (err) {
    if (err instanceof Refused) return { ok: false, error: err.code };
    throw err;
  }
}

type Named = { firstName: string; lastName: string };
const nameOf = (e: Named) => `${e.firstName} ${e.lastName}`;

function event(
  c: { id: string; tenantId: string; kind: ChecklistKind; employee: Named },
  what: string,
  actor: Actor,
  details: Record<string, string | number | null> = {},
) {
  return {
    action: `checklist.${what}`,
    tenantId: c.tenantId,
    actorUserId: actor.actorUserId,
    entityType: "Checklist",
    entityId: c.id,
    metadata: { checklist: c.kind, employee: nameOf(c.employee), ...details },
    ipAddress: actor.ipAddress,
  };
}

const VERB: Record<ChecklistKind, string> = {
  JOIN: "joins on",
  MOVE: "changes job on",
  LEAVE: "leaves on",
};

// ─────────────────────────────────────────────────────────────
// Starting (US-219)
// ─────────────────────────────────────────────────────────────

/** Start inside a change that already holds the tenant lock. The option must be on. */
async function start(
  tx: Tx,
  tenantId: string,
  input: { employeeId: string; kind: ChecklistKind; date: string },
  actor: Actor,
  now: Date,
): Promise<string> {
  const employee = await tx.employee.findFirst({
    where: { tenantId, id: input.employeeId },
    select: { firstName: true, lastName: true, status: true, ...subject },
  });
  if (!employee) throw new Refused("not_found");
  if (input.kind !== "LEAVE" && employee.status === "EXITED") throw new Refused("employee_left");
  const { employeeId, kind } = input;
  const open = await tx.checklist.count({ where: { tenantId, employeeId, kind, status: "OPEN" } });
  if (open > 0) throw new Refused("already_open");

  const tasks = planTasks(await tasksFor(tx, tenantId, kind), fromDay(input.date), now);
  const checklist = await tx.checklist.create({
    data: {
      tenantId,
      employeeId,
      kind,
      date: fromDay(input.date),
      startedById: actor.actorUserId,
    },
  });
  await tx.checklistTask.createMany({
    data: tasks.map((task, position) => ({
      ...task,
      tenantId,
      checklistId: checklist.id,
      position,
    })),
  });
  await writeAudit(
    event({ ...checklist, employee }, "started", actor, { date: input.date, tasks: tasks.length }),
    tx,
  );

  const people = await taskPeople(tx, tenantId);
  const counts = new Map<string, number>();
  for (const task of tasks)
    for (const id of people.for(task.team, employee)) counts.set(id, (counts.get(id) ?? 0) + 1);
  // One message for everybody with the same number of tasks.
  for (const count of new Set(counts.values()))
    await notify(
      {
        tenantId,
        recipientUserIds: [...counts].filter(([, n]) => n === count).map(([id]) => id),
        actorUserId: actor.actorUserId,
        type: "checklist.started",
        title: `${nameOf(employee)} ${VERB[kind]} ${input.date}`,
        body: count === 1 ? "There is 1 task for you." : `There are ${count} tasks for you.`,
        link: `/app/employees/checklists/${checklist.id}`,
      },
      tx,
    );
  return checklist.id;
}

export async function startChecklist(
  tenantId: string,
  input: { employeeId: string; kind: ChecklistKind; date: string },
  actor: Actor,
  now = new Date(),
): Promise<Result<{ id: string }>> {
  return change(tenantId, async (tx) => {
    // A year either way: enough to plan ahead, and it catches mistyped years.
    if (input.date < toDay(addDays(now, -366)) || input.date > toDay(addDays(now, 366)))
      throw new Refused("date_out_of_range");
    return { id: await start(tx, tenantId, input, actor, now) };
  });
}

// ─────────────────────────────────────────────────────────────
// Called by the employees module, inside its own change
// ─────────────────────────────────────────────────────────────

async function cancelOpen(
  tx: Tx,
  tenantId: string,
  employeeId: string,
  kinds: ChecklistKind[],
  reason: string,
  actor: Actor,
) {
  const open = await tx.checklist.findMany({
    where: { tenantId, employeeId, kind: { in: kinds }, status: "OPEN" },
    include: { employee: { select: { firstName: true, lastName: true } } },
  });
  await tx.checklist.updateMany({
    where: { id: { in: open.map((c) => c.id) } },
    data: { status: "CANCELLED", closedAt: new Date(), closedReason: reason },
  });
  await writeAudits(
    open.map((c) => event(c, "cancelled", actor, { reason })),
    tx,
  );
}

const isOn = async (tx: Tx, tenantId: string) =>
  (await tenantSwitches(tx, tenantId)).has("employees.checklists");

/** A new employee, when the person adding them asked for the checklist. */
export async function employeeJoined(
  tx: Tx,
  tenantId: string,
  employeeId: string,
  date: string,
  actor: Actor,
) {
  if (await isOn(tx, tenantId))
    await start(tx, tenantId, { employeeId, kind: "JOIN", date }, actor, new Date());
}

/** Somebody was marked as left; the employee row is already updated. */
export async function employeeLeft(
  tx: Tx,
  tenantId: string,
  employeeId: string,
  date: string,
  actor: Actor,
) {
  await cancelOpen(tx, tenantId, employeeId, ["JOIN", "MOVE"], "The employee left.", actor);
  if (!(await isOn(tx, tenantId))) return;
  const now = new Date();
  const prepared = await tx.checklist.count({
    where: {
      tenantId,
      employeeId,
      kind: "LEAVE",
      OR: [{ status: "OPEN" }, { status: "DONE", closedAt: { gte: addDays(now, -RECENT_DAYS) } }],
    },
  });
  if (prepared === 0) await start(tx, tenantId, { employeeId, kind: "LEAVE", date }, actor, now);
}

/** Somebody marked as left is back, or it was a mistake. */
export async function employeeReturned(tx: Tx, tenantId: string, employeeId: string, actor: Actor) {
  await cancelOpen(tx, tenantId, employeeId, ["LEAVE"], "The employee is back.", actor);
}

// ─────────────────────────────────────────────────────────────
// Doing tasks (US-220)
// ─────────────────────────────────────────────────────────────

export interface TaskChange {
  taskId: string;
  /** The state the person saw, so a click never overwrites a newer one. */
  seen: TaskState;
  state: TaskState;
  comment: string | null;
}

export async function setTask(
  tenantId: string,
  input: TaskChange,
  actor: Actor,
): Promise<Result<{ checklistId: string; completed: boolean }>> {
  const me = actor.actorUserId;
  return change(tenantId, async (tx) => {
    const task = await tx.checklistTask.findFirst({
      where: { tenantId, id: input.taskId },
      include: {
        checklist: {
          include: {
            employee: { select: { firstName: true, lastName: true, status: true, ...subject } },
          },
        },
      },
    });
    if (!task) throw new Refused("not_found");
    const { checklist } = task;
    const people = await taskPeople(tx, tenantId);
    const administrator = people.isAdministrator(me);
    const own = checklist.employee.membership?.userId === me;
    // Others must not learn that this person is leaving, the employee included.
    if (own) throw new Refused(administrator ? "own_checklist" : "not_found");
    if (!administrator && !people.for(task.team, checklist.employee).includes(me))
      throw new Refused("not_found");
    if (checklist.status === "CANCELLED") throw new Refused("cancelled");
    if (task.state !== input.seen) throw new Refused("changed_meanwhile");
    if (input.state === "NOT_NEEDED" && !input.comment) throw new Refused("comment_required");

    const now = new Date();
    const open = input.state === "OPEN";
    await tx.checklistTask.update({
      where: { id: task.id },
      data: {
        state: input.state,
        comment: open ? null : input.comment,
        decidedById: open ? null : me,
        decidedAt: open ? null : now,
      },
    });
    const what = { OPEN: "task_reopened", DONE: "task_done", NOT_NEEDED: "task_not_needed" };
    await writeAudit(
      event(checklist, what[input.state], actor, {
        task: task.title,
        ...(input.comment && !open ? { comment: input.comment } : {}),
      }),
      tx,
    );

    if (open && checklist.status === "DONE") {
      if (checklist.kind !== "LEAVE" && checklist.employee.status === "EXITED")
        throw new Refused("employee_left");
      const { employeeId, kind } = checklist;
      const another = await tx.checklist.count({
        where: { tenantId, employeeId, kind, status: "OPEN" },
      });
      if (another > 0) throw new Refused("already_open");
      await tx.checklist.update({
        where: { id: checklist.id },
        data: { status: "OPEN", closedAt: null },
      });
    }
    const left = await tx.checklistTask.count({
      where: { tenantId, checklistId: checklist.id, state: "OPEN" },
    });
    const completed = left === 0 && checklist.status === "OPEN";
    if (completed) {
      await tx.checklist.update({
        where: { id: checklist.id },
        data: { status: "DONE", closedAt: now },
      });
      await writeAudit(event(checklist, "completed", actor), tx);
      if (checklist.startedById)
        await notify(
          {
            tenantId,
            recipientUserIds: [checklist.startedById],
            actorUserId: me,
            type: "checklist.completed",
            title: `All tasks are done for ${nameOf(checklist.employee)}`,
            link: `/app/employees/checklists/${checklist.id}`,
          },
          tx,
        );
    }
    return { checklistId: checklist.id, completed };
  });
}

/** Stop a checklist (US-219 criterion 6). Callers must have checked `employee:manage`. */
export async function cancelChecklist(
  tenantId: string,
  input: { id: string; reason: string | null },
  actor: Actor,
): Promise<Result> {
  return change(tenantId, async (tx) => {
    const checklist = await tx.checklist.findFirst({
      where: { tenantId, id: input.id },
      include: { employee: { select: { firstName: true, lastName: true, ...subject } } },
    });
    if (!checklist) throw new Refused("not_found");
    if (checklist.employee.membership?.userId === actor.actorUserId)
      throw new Refused("own_checklist");
    if (checklist.status !== "OPEN") throw new Refused("ended");
    if (!input.reason) throw new Refused("comment_required");
    await tx.checklist.update({
      where: { id: checklist.id },
      data: { status: "CANCELLED", closedAt: new Date(), closedReason: input.reason },
    });
    await writeAudit(event(checklist, "cancelled", actor, { reason: input.reason }), tx);
    return {};
  });
}
