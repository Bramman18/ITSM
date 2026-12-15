import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ALL_PERMISSIONS, PERMISSIONS, SYSTEM_ROLES } from "./catalogue";

describe("permission catalogue", () => {
  it("uses <resource>:<action> keys in lower snake case", () => {
    for (const key of ALL_PERMISSIONS) {
      expect(key).toMatch(/^[a-z_]+:[a-z_]+$/);
    }
  });

  it("describes every permission", () => {
    for (const description of Object.values(PERMISSIONS)) {
      expect(description.length).toBeGreaterThan(0);
    }
  });
});

describe("system roles", () => {
  it("have unique keys", () => {
    const keys = SYSTEM_ROLES.map((r) => r.key);
    expect(new Set(keys).size).toBe(keys.length);
  });

  it("reference only catalogued permissions, without duplicates", () => {
    for (const role of SYSTEM_ROLES) {
      expect(new Set(role.permissions).size).toBe(role.permissions.length);
      for (const p of role.permissions) expect(ALL_PERMISSIONS).toContain(p);
    }
  });

  it("gives the auditor read-only access", () => {
    const auditor = SYSTEM_ROLES.find((r) => r.key === "auditor")!;
    expect(auditor.permissions.every((p) => p.endsWith(":read"))).toBe(true);
  });

  it("does not let employees approve or provision access", () => {
    const employee = SYSTEM_ROLES.find((r) => r.key === "employee")!;
    expect(employee.permissions).not.toContain("access_request:approve");
    expect(employee.permissions).not.toContain("access_request:provision");
  });
});

describe("docs/07-security/rbac-matrix.md", () => {
  it("matches the catalogue", () => {
    const md = readFileSync(join(process.cwd(), "docs/07-security/rbac-matrix.md"), "utf8");
    const rows = md
      .split(/\r?\n/)
      .filter((line) => /^\|\s*[a-z_]+:[a-z_]+\s*\|/.test(line))
      .map((line) =>
        line
          .split("|")
          .slice(1, -1)
          .map((c) => c.trim()),
      );

    expect(rows.map((r) => r[0]).sort()).toEqual([...ALL_PERMISSIONS].sort());

    for (const [permission, ...cells] of rows) {
      SYSTEM_ROLES.forEach((role, i) => {
        const granted = (role.permissions as readonly string[]).includes(permission);
        expect(cells[i] === "✓", `${role.key} / ${permission}`).toBe(granted);
      });
    }
  });
});
