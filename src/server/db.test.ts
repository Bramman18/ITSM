/**
 * Keeps the Row-Level Security escape hatch small (CR-0010): only `db.ts` may turn
 * the bypass on, and only the files listed in docs/07-security/tenant-isolation.md
 * may use the system view. Adding one means updating that document and this list.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";

const SRC = join(process.cwd(), "src");
const SYSTEM_VIEW_USERS = [
  "modules/platform/auth/password-reset.ts",
  "modules/platform/auth/service.ts",
  "modules/platform/tenants/service.ts",
  "modules/platform/users/service.ts",
  "server/db.ts",
];

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return e.name === "generated" ? [] : sources(path);
    return /\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name) ? [path] : [];
  });
}

const files = sources(SRC).map((p) => ({
  path: relative(SRC, p).split(sep).join("/"),
  text: readFileSync(p, "utf8"),
}));

describe("Row-Level Security bypass", () => {
  it("is switched on only in server/db.ts", () => {
    const users = files.filter((f) => f.text.includes("bypass_rls")).map((f) => f.path);
    expect(users).toEqual(["server/db.ts"]);
  });

  it("system view is used only where documented", () => {
    const users = files.filter((f) => /\bsystemDb\b/.test(f.text)).map((f) => f.path);
    expect(users.sort()).toEqual(SYSTEM_VIEW_USERS);
  });

  it("each use is listed in the security documentation", () => {
    const doc = readFileSync(join(process.cwd(), "docs/07-security/tenant-isolation.md"), "utf8");
    for (const path of SYSTEM_VIEW_USERS.filter((p) => p !== "server/db.ts")) {
      expect(doc).toContain(`src/${path}`);
    }
  });
});
