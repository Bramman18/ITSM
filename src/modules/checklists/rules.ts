import { z } from "zod";

/** Pure rules, ready-made tasks and shared types for checklists. Safe in client components. */

export const KINDS = ["JOIN", "MOVE", "LEAVE"] as const;
export type ChecklistKind = (typeof KINDS)[number];
export const TEAMS = ["MANAGER", "HR", "IT", "ACCESS"] as const;
export type Team = (typeof TEAMS)[number];
export type TaskState = "OPEN" | "DONE" | "NOT_NEEDED";
export type ChecklistStatus = "OPEN" | "DONE" | "CANCELLED";

export const KIND_LABELS: Record<ChecklistKind, string> = {
  JOIN: "Joining",
  MOVE: "Changing job",
  LEAVE: "Leaving",
};
/** What the checklist's date means. */
export const DATE_LABELS: Record<ChecklistKind, string> = {
  JOIN: "First day",
  MOVE: "Day of the change",
  LEAVE: "Last working day",
};
export const TEAM_LABELS: Record<Team, string> = {
  MANAGER: "Manager",
  HR: "People administrators",
  IT: "IT team",
  ACCESS: "Access team",
};

export const MAX_TASKS = 30;
export const MAX_DAYS = 90;
export const COMMENT_MAX = 500;
/** A leaving checklist completed this recently is not started again on exit (US-219). */
export const RECENT_DAYS = 90;

const TemplateTask = z.object({
  title: z
    .string()
    .trim()
    .min(3, "Write what to do in every task.")
    .max(120, "Use at most 120 characters for a task."),
  details: z
    .string()
    .trim()
    .max(300, "Use at most 300 characters for the details.")
    .transform((s) => s || null)
    .nullable(),
  team: z.enum(TEAMS, "Choose who does each task."),
  /** Days after the checklist's date; negative is before. */
  days: z
    .int("Enter the days as a whole number.")
    .min(-MAX_DAYS, `Use at most ${MAX_DAYS} days before the date.`)
    .max(MAX_DAYS, `Use at most ${MAX_DAYS} days after the date.`),
});
export type TemplateTask = z.infer<typeof TemplateTask>;

export const TemplateTasks = z
  .array(TemplateTask)
  .min(1, "Keep at least one task.")
  .max(MAX_TASKS, `Use at most ${MAX_TASKS} tasks.`);

const t = (team: Team, days: number, title: string, details: string | null = null) => ({
  team,
  days,
  title,
  details,
});

export const READY_MADE: Record<ChecklistKind, readonly TemplateTask[]> = {
  JOIN: [
    t("IT", -5, "Prepare a laptop and other equipment"),
    t("HR", -3, "Create the sign-in account", "Invite the person and link the account to them."),
    t("MANAGER", -3, "Decide which applications they need"),
    t("ACCESS", -1, "Give access to the applications"),
    t("MANAGER", 0, "Welcome them and explain the first week"),
    t("HR", 0, "Hand over the building pass"),
    t("MANAGER", 7, "Check that they have everything they need"),
  ],
  MOVE: [
    t("HR", 0, "Update job title, department and manager"),
    t("MANAGER", 0, "Decide which applications they still need"),
    t("ACCESS", 2, "Remove access they no longer need"),
    t("ACCESS", 2, "Give access for the new job"),
    t("IT", 5, "Change equipment if needed"),
  ],
  LEAVE: [
    t("MANAGER", -5, "Plan the handover of work and files"),
    t("HR", -5, "Give direct reports and applications to somebody else"),
    t("HR", 0, "Collect the building pass"),
    t("IT", 0, "Collect the laptop and other equipment"),
    t("ACCESS", 0, "Remove access to all applications"),
    t("HR", 0, "Suspend the sign-in account"),
    t("HR", 0, "Mark the employee as left"),
  ],
};

const DAY = 24 * 60 * 60 * 1000;
/** Calendar dates travel as `YYYY-MM-DD` and are stored as midnight UTC. */
export const toDay = (d: Date) => d.toISOString().slice(0, 10);
export const fromDay = (day: string) => new Date(`${day}T00:00:00Z`);
export const addDays = (d: Date, days: number) => new Date(d.getTime() + days * DAY);

/** When each task is due, soonest first. Never before today: nobody can work in the past. */
export function planTasks(tasks: readonly TemplateTask[], date: Date, today: Date) {
  const start = fromDay(toDay(today));
  return tasks
    .map(({ days, ...task }) => {
      const due = addDays(date, days);
      return { ...task, dueDate: due < start ? start : due };
    })
    .sort((a, b) => a.dueDate.getTime() - b.dueDate.getTime());
}

export const isOverdue = (task: { state: TaskState; dueDate: Date }, now: Date) =>
  task.state === "OPEN" && toDay(task.dueDate) < toDay(now);
