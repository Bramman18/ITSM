import { describe, expect, it } from "vitest";
import { actionLabel, describeMetadata, recordHref } from "./describe";

describe("describeMetadata", () => {
  it("shows changed fields as before → after", () => {
    expect(
      describeMetadata({
        before: { timezone: "UTC", industry: null },
        after: { timezone: "Asia/Kolkata", industry: "IT" },
      }),
    ).toEqual(["timezone: UTC → Asia/Kolkata", "industry: — → IT"]);
  });

  it("lists the values of a created or removed record, skipping empty ones", () => {
    expect(describeMetadata({ after: { name: "Finance", code: null } })).toEqual(["name: Finance"]);
    expect(describeMetadata({ before: { name: "HR" } })).toEqual(["name: HR"]);
  });

  it("shows role lists and other details", () => {
    expect(describeMetadata({ before: ["employee"], after: ["employee", "manager"] })).toEqual([
      "employee → employee, manager",
    ]);
    expect(describeMetadata({ missing: ["user:read"], reason: "Unpaid" })).toEqual([
      "missing: user:read",
      "reason: Unpaid",
    ]);
  });

  it("shortens very long values", () => {
    const [line] = describeMetadata({ note: "x".repeat(500) });
    expect(line.length).toBeLessThan(200);
    expect(line.endsWith("…")).toBe(true);
  });
});

describe("labels and links", () => {
  it("names known actions and falls back to the raw action", () => {
    expect(actionLabel("user.invited")).toBe("Person invited");
    expect(actionLabel("user.removed")).toBe("Person removed");
    expect(actionLabel("something.new")).toBe("something.new");
  });

  it("links records that have a page", () => {
    expect(recordHref("Department", "d1")).toBe("/app/organisation/departments/d1");
    expect(recordHref("Membership", "m1")).toBeNull();
    expect(recordHref(null, null)).toBeNull();
  });
});
