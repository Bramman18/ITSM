/**
 * Every protected page and server action against every kind of caller (US-113),
 * through the real guards, real sessions and the real database. The expected result
 * for each cell is the published matrix (docs/07-security/route-access.md).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const request = vi.hoisted(() => ({ token: undefined as string | undefined }));

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) => (request.token ? { name, value: request.token } : undefined),
    set: () => {},
    delete: () => {},
  }),
  headers: async () => new Headers({ "x-forwarded-for": "203.0.113.77" }),
}));
vi.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`NEXT_REDIRECT ${to}`);
  },
}));
vi.mock("next/cache", () => ({ io: async () => {} }));

import { hashPassword } from "@/modules/platform/auth/password";
import { signIn } from "@/modules/platform/auth/service";
import { requireActionAccess, requirePageAccess } from "@/modules/platform/auth/current";
import { ACTION_ACCESS, PAGE_ACCESS, outcome, type Outcome } from "@/modules/platform/rbac/access";
import { MATRIX_SUBJECTS, MATRIX_TARGETS } from "@/modules/platform/rbac/access-matrix";
import { provisionSystemRoles, syncPermissionCatalogue } from "@/modules/platform/rbac/provision";
import { ALL_SWITCHES } from "@/modules/platform/features/catalogue";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const PASSWORD = "access matrix test password";

let tenantId: string;
const userIds: string[] = [];
/** Session token per matrix column; undefined for the anonymous caller. */
const tokens = new Map<string, string | undefined>();

beforeAll(async () => {
  const tenant = await db.tenant.create({
    data: { slug: `access-${RUN}`, name: `Access ${RUN}`, status: "ACTIVE" },
  });
  tenantId = tenant.id;
  // The matrix describes an organisation that has every feature (US-122).
  await db.tenantFeature.createMany({ data: ALL_SWITCHES.map((key) => ({ tenantId, key })) });
  await db.$transaction(
    async (tx) => {
      await syncPermissionCatalogue(tx);
      await provisionSystemRoles(tx, tenantId);
    },
    { timeout: 15_000 },
  );
  const passwordHash = await hashPassword(PASSWORD);

  for (const s of MATRIX_SUBJECTS) {
    if (!s.subject.signedIn) {
      tokens.set(s.label, undefined);
      continue;
    }
    const email = `${s.label.toLowerCase().replace(/\W+/g, "-")}-${RUN}@${DOMAIN}`;
    const user = await db.user.create({
      data: {
        email,
        displayName: s.label,
        status: "ACTIVE",
        passwordHash,
        isPlatformAdmin: s.subject.isPlatformAdmin,
      },
    });
    userIds.push(user.id);
    if (s.roleKey) {
      const role = await db.role.findFirstOrThrow({ where: { tenantId, key: s.roleKey } });
      await db.membership.create({
        data: {
          tenantId,
          userId: user.id,
          status: "ACTIVE",
          roles: { create: { roleId: role.id } },
        },
      });
    }
    // A real sign-in: members of exactly one organisation get it as their active one.
    const result = await signIn({
      email,
      password: PASSWORD,
      ipAddress: null,
      userAgent: "vitest",
    });
    if (!result.ok) throw new Error(`sign-in failed for ${s.label}`);
    tokens.set(s.label, result.sessionToken);
  }
}, 120_000);

afterAll(async () => {
  await purgeAuditEvents({
    OR: [{ tenantId }, { actorUserId: { in: userIds } }],
  });
  await db.tenant.delete({ where: { id: tenantId } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await disconnect();
});

/** Run a guard as the given caller and classify what happened. */
async function attempt(label: string, guard: () => Promise<unknown>): Promise<Outcome> {
  request.token = tokens.get(label);
  try {
    await guard();
    return "allow";
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (message === "NEXT_NOT_FOUND") return "not_found";
    if (message === "NEXT_REDIRECT /sign-in") return "sign_in";
    if (message === "NEXT_REDIRECT /app") return "choose_org";
    throw err;
  } finally {
    request.token = undefined;
  }
}

const protectedTargets = MATRIX_TARGETS.filter(
  (t) => t.access.kind !== "public" && t.kind !== "api",
);

describe("route access matrix (US-113)", () => {
  it.each(MATRIX_SUBJECTS.map((s) => [s.label, s] as const))(
    "%s gets the documented result on every page and action",
    async (label, s) => {
      const results: Record<string, Outcome> = {};
      const expected: Record<string, Outcome> = {};
      for (const t of protectedTargets) {
        results[t.name] = await attempt(label, () =>
          t.kind === "page"
            ? requirePageAccess(t.name as Parameters<typeof requirePageAccess>[0])
            : requireActionAccess(t.name as Parameters<typeof requireActionAccess>[0]),
        );
        expected[t.name] = outcome(t.access, s.subject);
      }
      expect(results).toEqual(expected);
    },
  );

  it("audits every refusal with the missing permission and the page or action", async () => {
    const before = new Date();
    expect(await attempt("Employee", () => requirePageAccess("/app/audit"))).toBe("not_found");
    expect(await attempt("Manager", () => requireActionAccess("people.invite"))).toBe("not_found");

    const denied = await db.auditEvent.findMany({
      where: { tenantId, action: "auth.permission_denied", createdAt: { gte: before } },
      orderBy: { createdAt: "asc" },
    });
    expect(denied.map((d) => d.metadata)).toEqual([
      { missing: ["audit:read"], target: "/app/audit" },
      { missing: ["user:manage", "role:manage"], target: "people.invite" },
    ]);
    expect(denied[0].ipAddress).toBe("203.0.113.77");
  });

  it("treats a suspended membership as no organisation, even in an open session (US-121)", async () => {
    const admin = MATRIX_SUBJECTS.find((s) => s.roleKey === "org_admin")!;
    const membership = await db.membership.findFirstOrThrow({
      where: { tenantId, user: { displayName: admin.label } },
    });
    // Suspended directly, so the session still names the organisation.
    await db.membership.update({ where: { id: membership.id }, data: { status: "SUSPENDED" } });
    try {
      expect(await attempt(admin.label, () => requirePageAccess("/app/people"))).toBe("choose_org");
      expect(await attempt(admin.label, () => requireActionAccess("people.changeMember"))).toBe(
        "choose_org",
      );
    } finally {
      await db.membership.update({ where: { id: membership.id }, data: { status: "ACTIVE" } });
    }
    expect(await attempt(admin.label, () => requirePageAccess("/app/people"))).toBe("allow");
  });

  it("covers every system role", () => {
    const roles = MATRIX_SUBJECTS.filter((s) => s.roleKey).length;
    expect(roles).toBe(7);
    expect(protectedTargets.length).toBeGreaterThan(20);
  });
});

describe("features a tenant does not have (US-122)", () => {
  it("are not found for every role, whatever its permissions, and core pages still work", async () => {
    const isFeature = (path: string) =>
      /\/app\/(employees|applications|requests)|^(employees|applications|requests)\./.test(path);
    const pages = Object.keys(PAGE_ACCESS).filter(isFeature) as "/app/employees"[];
    const actions = Object.keys(ACTION_ACCESS).filter(isFeature) as "employees.save"[];
    expect(pages.length + actions.length).toBeGreaterThanOrEqual(8);

    await db.tenantFeature.deleteMany({ where: { tenantId } });
    try {
      for (const { label } of MATRIX_SUBJECTS.filter((s) => s.roleKey)) {
        for (const page of pages)
          expect(await attempt(label, () => requirePageAccess(page)), `${label} ${page}`).toBe(
            "not_found",
          );
        for (const action of actions)
          expect(
            await attempt(label, () => requireActionAccess(action)),
            `${label} ${action}`,
          ).toBe("not_found");
      }
      expect(
        await attempt("Organisation Administrator", () => requirePageAccess("/app/people")),
      ).toBe("allow");
    } finally {
      await db.tenantFeature.createMany({ data: ALL_SWITCHES.map((key) => ({ tenantId, key })) });
    }
  });
});
