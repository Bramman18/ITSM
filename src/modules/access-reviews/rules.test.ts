import { describe, expect, it } from "vitest";
import { effectiveSwitches } from "@/modules/platform/features/catalogue";
import { addMonths, fromDay, isOverdue, nextReviews, reviewerKinds, toDay } from "./rules";

describe("access review rules (US-214 to US-216)", () => {
  it("offers only the reviewers the organisation has", () => {
    const base = ["employees", "applications", "access_requests"];
    expect(reviewerKinds(effectiveSwitches(base))).toEqual(["ADMIN"]);
    expect(
      reviewerKinds(
        effectiveSwitches([...base, "employees.reporting_lines", "applications.owners"]),
      ),
    ).toEqual(["MANAGER", "OWNER", "ADMIN"]);
  });

  it("adds months without skipping short ones", () => {
    const later = (day: string, n: number) => toDay(addMonths(fromDay(day), n));
    expect(later("2026-12-24", 3)).toBe("2027-03-24");
    expect(later("2026-11-30", 3)).toBe("2027-02-28");
    expect(later("2027-08-31", 6)).toBe("2028-02-29");
  });

  it("is overdue from the day after the due date, while open", () => {
    const r = { status: "OPEN" as const, dueDate: fromDay("2027-01-10") };
    expect(isOverdue(r, new Date("2027-01-10T23:00:00Z"))).toBe(false);
    expect(isOverdue(r, new Date("2027-01-11T00:00:00Z"))).toBe(true);
    expect(isOverdue({ ...r, status: "CLOSED" }, new Date("2027-02-01T00:00:00Z"))).toBe(false);
  });

  it("repeats only the newest review of each kind", () => {
    const review = (id: string, over: object = {}) => ({
      id,
      name: id,
      status: "CLOSED" as const,
      reviewer: "MANAGER" as const,
      applicationId: null,
      repeatMonths: 3,
      closedAt: fromDay("2027-01-10"),
      ...over,
    });
    const from = (...rs: ReturnType<typeof review>[]) => nextReviews(rs).map((n) => n.from);
    expect(from(review("new"), review("old"))).toEqual(["new"]);
    // The next one is already running.
    expect(from(review("new", { status: "OPEN", closedAt: null }), review("old"))).toEqual([]);
    // A cancelled one does not count; one that does not repeat ends the series.
    expect(from(review("new", { status: "CANCELLED" }), review("old"))).toEqual(["old"]);
    expect(from(review("new", { repeatMonths: null }), review("old"))).toEqual([]);
    expect(from(review("year", { reviewer: "OWNER", repeatMonths: 12 }), review("q"))).toEqual([
      "q",
      "year",
    ]);
  });
});
