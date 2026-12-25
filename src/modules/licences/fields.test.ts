import { describe, expect, it } from "vitest";
import { LICENCE_FIELDS, LicenceFields } from "./fields";
import { hasEnded, seatsText, tooMany } from "./rules";

const APP = "3f0e8c5a-7a44-4a53-9f0e-1d1f3f0b7a11";
const form = (over: Record<string, string> = {}) => ({
  ...Object.fromEntries(LICENCE_FIELDS.map((k) => [k, ""])),
  applicationId: APP,
  name: " Business ",
  type: "SUBSCRIPTION",
  ...over,
});
const problems = (over: Record<string, string>) =>
  LicenceFields.safeParse(form(over)).error?.issues.map((i) => i.path[0]) ?? [];

describe("licence fields (US-307)", () => {
  it("reads text; empty seats mean no limit", () => {
    expect(LicenceFields.parse(form())).toMatchObject({
      name: "Business",
      seats: null,
      cost: null,
    });
    expect(LicenceFields.parse(form({ seats: "25", cost: "10.5", currency: "usd" }))).toMatchObject(
      { seats: 25, cost: "10.5", currency: "USD" },
    );
    expect(LicenceFields.parse(form({ currency: "EUR" })).currency).toBeNull();
  });

  it("refuses wrong values at the right field", () => {
    expect(problems({ applicationId: "" })).toEqual(["applicationId"]);
    for (const seats of ["0", "-1", "2.5", "1000001", "many"])
      expect(problems({ seats })).toEqual(["seats"]);
    expect(problems({ cost: "10" })).toEqual(["currency"]);
    expect(problems({ startDate: "2026-02-01", endDate: "2026-01-31" })).toEqual(["endDate"]);
    expect(problems({ endDate: "2026-02-30" })).toEqual(["endDate"]);
  });
});

describe("licence rules", () => {
  it("counts the last day as valid, and only more than bought as too many", () => {
    expect(hasEnded("2026-12-26", "2026-12-26")).toBe(false);
    expect(hasEnded("2026-12-25", "2026-12-26")).toBe(true);
    expect(hasEnded(null, "2026-12-26")).toBe(false);
    expect([tooMany(5, 5), tooMany(5, 7), tooMany(null, 99)]).toEqual([0, 2, 0]);
    expect(seatsText(5, 7)).toBe("7 of 5 used");
    expect(seatsText(null, null)).toBe("No limit");
  });
});
