import { describe, expect, it } from "vitest";
import {
  ALL_SWITCHES,
  FEATURES,
  effectiveSwitches,
  missingRequirement,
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
