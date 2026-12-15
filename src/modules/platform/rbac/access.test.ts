/**
 * Static checks that every page, server action and API route is listed in the access
 * registry and calls its guard first (US-113). A new page or action that is not
 * registered, or forgets its guard, fails here.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { describe, expect, it } from "vitest";
import { ACTION_ACCESS, API_ACCESS, PAGE_ACCESS } from "./access";
import { matrixHeader, matrixRows } from "./access-matrix";

const APP_DIR = join(process.cwd(), "src", "app");

function files(dir: string, name: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const path = join(dir, e.name);
    if (e.isDirectory()) return files(path, name);
    return e.name === name ? [path] : [];
  });
}

const rel = (path: string) => relative(APP_DIR, path).split(sep).join("/");
// Route groups such as "(auth)" organise folders without appearing in the address.
const routeOf = (path: string) =>
  "/" +
  rel(path)
    .replace(/\([\w-]+\)\//g, "")
    .replace(/\/?[^/]+$/, "");
const read = (path: string) => readFileSync(path, "utf8");

/** Older guard helpers that pages and actions must no longer call directly. */
const DIRECT_GUARDS = /\b(requireTenantPermission|requirePlatformAdmin|requireUser)\s*\(/;

describe("pages", () => {
  const pages = files(APP_DIR, "page.tsx");

  it("are all in the registry, and the registry lists no missing page", () => {
    expect(pages.map(routeOf).sort()).toEqual(Object.keys(PAGE_ACCESS).sort());
  });

  it.each(pages.map((p) => [routeOf(p), p] as const))("%s calls its guard", (route, path) => {
    const source = read(path);
    const access = PAGE_ACCESS[route as keyof typeof PAGE_ACCESS];
    expect(source).not.toMatch(DIRECT_GUARDS);
    if (access.kind === "public") {
      expect(route.startsWith("/app")).toBe(false);
      expect(source).not.toContain("requirePageAccess(");
    } else {
      expect(source).toContain(`requirePageAccess("${route}")`);
    }
  });
});

describe("server actions", () => {
  const actionFiles = files(APP_DIR, "actions.ts");
  const exported = actionFiles.flatMap((path) =>
    [...read(path).matchAll(/^export async function (\w+)\(/gm)].map((m) => ({
      file: rel(path),
      fn: m[1],
      path,
    })),
  );

  it("are all in the registry, and the registry lists no missing action", () => {
    const listed = Object.values(ACTION_ACCESS).map((a) => `${a.file}#${a.fn}`);
    expect(exported.map((e) => `${e.file}#${e.fn}`).sort()).toEqual(listed.sort());
  });

  it.each(Object.entries(ACTION_ACCESS))("%s checks access before anything else", (key, a) => {
    const source = read(join(APP_DIR, a.file));
    const start = source.indexOf(`export async function ${a.fn}(`);
    const next = source.indexOf("\nexport ", start + 1);
    const body = source.slice(start, next === -1 ? undefined : next);
    expect(body).not.toMatch(DIRECT_GUARDS);

    if (a.kind === "public") {
      expect(body).not.toMatch(/requireActionAccess\(|\bactor\(/);
      return;
    }
    const guard = body.search(
      new RegExp(`(requireActionAccess|actor)\\("${key.replace(".", "\\.")}"\\)`),
    );
    expect(
      guard,
      `${key} must call requireActionAccess("${key}") or actor("${key}")`,
    ).toBeGreaterThan(-1);
    const formUse = body.search(/formData\.|readSessionCookie|await (?!actor|requireActionAccess)/);
    if (formUse !== -1) expect(guard).toBeLessThan(formUse);
    if (body.includes(`actor("${key}")`)) {
      // The file's shared helper must pass the key on to the registry guard.
      expect(source).toMatch(
        /async function actor\(action[^)]*\)\s*\{[^}]*?await requireActionAccess\(action\)/,
      );
    }
  });
});

describe("API routes", () => {
  it("are all in the registry", () => {
    const routes = files(APP_DIR, "route.ts").map(routeOf);
    expect(routes.sort()).toEqual(Object.keys(API_ACCESS).sort());
  });
});

describe("docs/07-security/route-access.md", () => {
  it("matches the registry and the system roles", () => {
    const md = read(join(process.cwd(), "docs/07-security/route-access.md"));
    const tableRows = md
      .split(/\r?\n/)
      .filter((line) => /^\|\s*`/.test(line))
      .map((line) =>
        line
          .split("|")
          .slice(1, -1)
          .map((c) => c.trim()),
      );
    const header = md
      .split(/\r?\n/)
      .find((line) => line.startsWith("| Page / action"))
      ?.split("|")
      .slice(1, -1)
      .map((c) => c.trim());
    expect(header).toEqual(matrixHeader());
    expect(tableRows).toEqual(matrixRows());
  });
});

describe("tenant context (US-114)", () => {
  // Organisation pages and actions must take the tenant from the session
  // (`user.tenant.id`), never from the form or the address. Two places legitimately
  // name a tenant: switching organisation (checked against the user's memberships)
  // and platform administration (platform administrators act across tenants).
  const ALLOWED = ["app/actions.ts"];
  const tenantFiles = files(join(APP_DIR, "app"), "page.tsx")
    .concat(files(join(APP_DIR, "app"), "actions.ts"))
    .filter((p) => !rel(p).startsWith("app/platform/") && !ALLOWED.includes(rel(p)));

  it.each(tenantFiles.map((p) => [rel(p), p] as const))(
    "%s reads no tenant id from input",
    (_, p) => {
      const source = read(p);
      expect(source).not.toMatch(/formData\.get\(\s*["']tenantId["']\s*\)/);
      expect(source).not.toMatch(/(query|searchParams|params)\??\.tenantId/);
    },
  );
});
