import { describe, expect, it } from "vitest";
import {
  ALL_SWITCHES,
  FEATURES,
  effectiveSwitches,
  missingRequirement,
  needs,
  permissionAvailable,
} from "./catalogue";

describe("feature catalogue (US-122, US-123)", () => {
  it("names every option after its feature, once", () => {
    for (const f of FEATURES)
      for (const o of f.options) expect(o.key.startsWith(`${f.key}.`)).toBe(true);
    expect(new Set(ALL_SWITCHES).size).toBe(ALL_SWITCHES.length);
  });

  it("counts an option only with its feature and what it requires", () => {
    expect([...effectiveSwitches(["employees.reporting_lines"])]).toEqual([]);
    expect([...effectiveSwitches(["applications", "applications.owners"])]).toEqual([
      "applications",
    ]);
    expect([...effectiveSwitches(ALL_SWITCHES)]).toEqual([...ALL_SWITCHES]);
    expect([...effectiveSwitches(["unknown"])]).toEqual([]);
    // Needs are followed through: no owners means no owner approval.
    const noEmployees = ALL_SWITCHES.filter((k) => k !== "employees");
    expect([...effectiveSwitches(noEmployees)]).toEqual([
      "applications",
      "assets",
      "assets.purchases",
      "assets.import",
      "assets.licences",
    ]);
    const noOwners = effectiveSwitches(ALL_SWITCHES.filter((k) => k !== "applications.owners"));
    expect(noOwners.has("access_requests")).toBe(true);
    expect(noOwners.has("access_requests.owner_approval")).toBe(false);
  });

  it("lists every switch after the ones it needs", () => {
    ALL_SWITCHES.forEach((key, i) => {
      for (const n of needs(key)) expect(ALL_SWITCHES.indexOf(n)).toBeLessThan(i);
    });
  });

  it("says what is missing", () => {
    expect(missingRequirement(new Set(["applications", "applications.owners"]))).toEqual({
      key: "applications.owners",
      requires: "employees",
    });
    expect(missingRequirement(new Set(ALL_SWITCHES))).toBeNull();
  });

  it("switches a feature's permissions off with it, never the core ones", () => {
    const none = effectiveSwitches([]);
    expect(permissionAvailable("employee:read", none)).toBe(false);
    expect(permissionAvailable("application:manage", none)).toBe(false);
    expect(permissionAvailable("user:manage", none)).toBe(true);
    expect(permissionAvailable("employee:read", effectiveSwitches(["employees"]))).toBe(true);
  });
});
