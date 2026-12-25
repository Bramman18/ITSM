import { describe, expect, it } from "vitest";
import {
  KINDS,
  READY_MADE,
  TemplateTasks,
  fromDay,
  isOverdue,
  planTasks,
  toDay,
  type TemplateTask,
} from "./rules";

const task = (over: Partial<TemplateTask> = {}): TemplateTask => ({
  title: "Do it",
  details: null,
  team: "IT",
  days: 0,
  ...over,
});

describe("checklist rules", () => {
  it("has valid ready-made tasks for every kind", () => {
    for (const kind of KINDS)
      expect(TemplateTasks.parse(READY_MADE[kind])).toEqual(READY_MADE[kind]);
  });

  it("orders tasks by due date and never plans one in the past", () => {
    const plan = planTasks(
      [task({ title: "after", days: 2 }), task({ title: "before", days: -10 }), task()],
      fromDay("2026-03-01"),
      new Date("2026-02-25T15:00:00Z"),
    );
    expect(plan.map((p) => [p.title, toDay(p.dueDate)])).toEqual([
      ["before", "2026-02-25"],
      ["Do it", "2026-03-01"],
      ["after", "2026-03-03"],
    ]);
  });

  it("refuses empty lists, too many tasks and bad values", () => {
    for (const bad of [
      [],
      Array.from({ length: 31 }, () => task()),
      [task({ title: " " })],
      [task({ days: 91 })],
      [task({ days: 1.5 })],
      [{ ...task(), team: "CEO" }],
    ])
      expect(TemplateTasks.safeParse(bad).success).toBe(false);
    expect(TemplateTasks.parse([task({ title: " Ok then ", details: " " })])).toEqual([
      task({ title: "Ok then" }),
    ]);
  });

  it("calls a task overdue from the day after it was due, while it is open", () => {
    const t = { state: "OPEN" as const, dueDate: fromDay("2026-01-10") };
    expect(isOverdue(t, new Date("2026-01-10T23:59:00Z"))).toBe(false);
    expect(isOverdue(t, new Date("2026-01-11T00:00:00Z"))).toBe(true);
    expect(isOverdue({ ...t, state: "DONE" }, new Date("2026-02-01"))).toBe(false);
  });
});
