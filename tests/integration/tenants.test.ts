/**
 * Integration tests for tenant management (US-101, US-102) against the real database.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { SYSTEM_ROLES } from "@/modules/platform/rbac/catalogue";
import {
  completePasswordSetup,
  getSessionByToken,
  issuePasswordSetup,
  listAvailableTenants,
  signIn,
} from "@/modules/platform/auth/service";
import {
  createTenant,
  getTenantDetail,
  listTenants,
  reactivateTenant,
  resendAdminSetupLink,
  suspendTenant,
} from "@/modules/platform/tenants/service";
import { purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const slug = (name: string) => `${name}-${RUN}`;
const PASSWORD = "correct horse battery staple";
const client = { ipAddress: "203.0.113.20", userAgent: "vitest" };

let actor: { actorUserId: string; ipAddress: string | null };

const newTenant = (name: string, adminEmail = email(`${name}-admin`)) =>
  createTenant(
    {
      name: `${name} ${RUN}`,
      slug: slug(name),
      organisationName: `${name} ${RUN} Ltd`,
      adminName: `${name} Admin`,
      adminEmail,
    },
    actor,
  );

async function activate(userId: string) {
  const token = await issuePasswordSetup(userId);
  expect((await completePasswordSetup({ token, password: PASSWORD, ipAddress: null })).ok).toBe(
    true,
  );
}

beforeAll(async () => {
  const platformAdmin = await db.user.create({
    data: {
      email: email("platform"),
      displayName: "Platform",
      isPlatformAdmin: true,
      status: "ACTIVE",
    },
  });
  actor = { actorUserId: platformAdmin.id, ipAddress: "203.0.113.1" };
});

afterAll(async () => {
  const tenants = await db.tenant.findMany({ where: { slug: { endsWith: `-${RUN}` } } });
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  const tenantIds = tenants.map((t) => t.id);
  const userIds = users.map((u) => u.id);
  await purgeAuditEvents({
    OR: [
      { tenantId: { in: tenantIds } },
      { actorUserId: { in: userIds } },
      { entityId: { in: userIds } },
    ],
  });
  await purgeAuditEvents({
    metadata: { path: ["email"], string_ends_with: `-${RUN}@${DOMAIN}` },
  });
  await db.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
});

describe("create a tenant (US-101)", () => {
  it("creates a trial tenant with organisation, system roles and an org admin", async () => {
    const result = await newTenant("acme");
    expect(result).toMatchObject({ ok: true, invite: "setup_link_sent", emailDelivered: false });
    if (!result.ok) return;

    const tenant = await db.tenant.findUniqueOrThrow({
      where: { id: result.tenantId },
      include: { organisations: true, roles: true },
    });
    expect(tenant.status).toBe("TRIAL");
    expect(tenant.organisations.map((o) => o.name)).toEqual([`acme ${RUN} Ltd`]);
    expect(tenant.roles.map((r) => r.key).sort()).toEqual(SYSTEM_ROLES.map((r) => r.key).sort());

    const admin = await db.user.findUniqueOrThrow({
      where: { email: email("acme-admin") },
      include: { memberships: { include: { roles: { include: { role: true } } } } },
    });
    expect(admin.status).toBe("INVITED");
    expect(admin.isPlatformAdmin).toBe(false);
    expect(admin.memberships[0].tenantId).toBe(result.tenantId);
    expect(admin.memberships[0].roles.map((r) => r.role.key)).toEqual(["org_admin"]);

    const setupLinks = await db.authToken.count({ where: { userId: admin.id, usedAt: null } });
    expect(setupLinks).toBe(1);

    const created = await db.auditEvent.findFirst({
      where: {
        action: "platform.tenant_created",
        tenantId: result.tenantId,
        actorUserId: actor.actorUserId,
      },
    });
    expect(created).not.toBeNull();
  });

  it("lets the invited admin set a password and land in the new tenant", async () => {
    const result = await newTenant("landing");
    if (!result.ok) throw new Error("create failed");
    const admin = await db.user.findUniqueOrThrow({ where: { email: email("landing-admin") } });
    await activate(admin.id);
    const signedIn = await signIn({ email: email("landing-admin"), password: PASSWORD, ...client });
    if (!signedIn.ok) throw new Error("sign-in failed");
    expect((await getSessionByToken(signedIn.sessionToken))?.tenant?.id).toBe(result.tenantId);
  });

  it("adds an existing user without touching their password", async () => {
    const first = await newTenant("first", email("shared"));
    if (!first.ok) throw new Error("create failed");
    const shared = await db.user.findUniqueOrThrow({ where: { email: email("shared") } });
    await activate(shared.id);
    const hashBefore = (await db.user.findUniqueOrThrow({ where: { id: shared.id } })).passwordHash;

    const second = await newTenant("second", email("shared").toUpperCase());
    expect(second).toMatchObject({ ok: true, invite: "access_email_sent" });

    const after = await db.user.findUniqueOrThrow({ where: { id: shared.id } });
    expect(after.passwordHash).toBe(hashBefore);
    expect(await db.authToken.count({ where: { userId: shared.id, usedAt: null } })).toBe(0);
    expect((await listAvailableTenants(shared.id)).length).toBe(2);
  });

  it("rejects a duplicate short code without creating anything", async () => {
    await newTenant("dupe");
    const before = await db.tenant.count();
    const again = await createTenant(
      {
        name: "Other",
        slug: slug("dupe"),
        organisationName: "Other",
        adminName: "X",
        adminEmail: email("dupe2"),
      },
      actor,
    );
    expect(again).toEqual({ ok: false, error: "slug_taken" });
    expect(await db.tenant.count()).toBe(before);
    expect(await db.user.findUnique({ where: { email: email("dupe2") } })).toBeNull();
  });

  it("rejects invalid and reserved short codes", async () => {
    const base = { name: "X", organisationName: "X", adminName: "X", adminEmail: email("bad") };
    expect(await createTenant({ ...base, slug: "admin" }, actor)).toEqual({
      ok: false,
      error: "slug_invalid",
      problem: "reserved",
    });
    expect(await createTenant({ ...base, slug: "Bad Slug!" }, actor)).toMatchObject({
      ok: false,
      error: "slug_invalid",
    });
  });

  it("re-sends set-up links only to admins without a password", async () => {
    const result = await newTenant("resend");
    if (!result.ok) throw new Error("create failed");
    const admin = await db.user.findUniqueOrThrow({ where: { email: email("resend-admin") } });

    expect(
      await resendAdminSetupLink({ tenantId: result.tenantId, userId: admin.id }, actor),
    ).toEqual({
      ok: true,
      emailDelivered: false,
    });
    expect(await db.authToken.count({ where: { userId: admin.id, usedAt: null } })).toBe(1);

    await activate(admin.id);
    expect(
      await resendAdminSetupLink({ tenantId: result.tenantId, userId: admin.id }, actor),
    ).toEqual({
      ok: false,
    });
  });

  it("lists tenants with member counts and shows detail with history", async () => {
    const result = await newTenant("listed");
    if (!result.ok) throw new Error("create failed");
    const row = (await listTenants()).find((t) => t.id === result.tenantId);
    expect(row).toMatchObject({ slug: slug("listed"), status: "TRIAL", memberCount: 1 });

    const detail = await getTenantDetail(result.tenantId);
    expect(detail?.admins).toEqual([
      expect.objectContaining({ email: email("listed-admin"), awaitingPassword: true }),
    ]);
    expect(detail?.history.map((h) => h.action)).toEqual(
      expect.arrayContaining(["platform.tenant_created", "platform.tenant_admin_invited"]),
    );
    expect(await getTenantDetail(randomUUID())).toBeNull();
  });
});

describe("suspend and reactivate (US-102)", () => {
  it("ends sessions at once, blocks access, keeps data, and restores the previous status", async () => {
    const result = await newTenant("susp");
    if (!result.ok) throw new Error("create failed");
    const tenantId = result.tenantId;
    const admin = await db.user.findUniqueOrThrow({ where: { email: email("susp-admin") } });
    await activate(admin.id);

    const signedIn = await signIn({ email: email("susp-admin"), password: PASSWORD, ...client });
    if (!signedIn.ok) throw new Error("sign-in failed");
    expect((await getSessionByToken(signedIn.sessionToken))?.tenant?.id).toBe(tenantId);

    expect(await suspendTenant({ tenantId, reason: "Contract ended" }, actor)).toEqual({
      ok: true,
    });
    expect((await db.tenant.findUniqueOrThrow({ where: { id: tenantId } })).status).toBe(
      "SUSPENDED",
    );
    expect(await getSessionByToken(signedIn.sessionToken)).toBeNull();
    expect(await listAvailableTenants(admin.id)).toEqual([]);

    // Signing in again does not give access to the suspended tenant.
    const again = await signIn({ email: email("susp-admin"), password: PASSWORD, ...client });
    if (!again.ok) throw new Error("sign-in failed");
    expect((await getSessionByToken(again.sessionToken))?.tenant).toBeNull();

    // Data is kept.
    expect(await db.organisation.count({ where: { tenantId } })).toBe(1);
    expect(await db.membership.count({ where: { tenantId } })).toBe(1);

    expect(await suspendTenant({ tenantId, reason: "Twice" }, actor)).toEqual({
      ok: false,
      error: "invalid_state",
    });

    expect(await reactivateTenant({ tenantId, reason: "Contract renewed" }, actor)).toEqual({
      ok: true,
    });
    expect((await db.tenant.findUniqueOrThrow({ where: { id: tenantId } })).status).toBe("TRIAL");
    expect((await listAvailableTenants(admin.id)).map((t) => t.id)).toEqual([tenantId]);

    const history = (await getTenantDetail(tenantId))!.history;
    expect(history.find((h) => h.action === "platform.tenant_suspended")?.reason).toBe(
      "Contract ended",
    );
    expect(history.find((h) => h.action === "platform.tenant_reactivated")?.reason).toBe(
      "Contract renewed",
    );
  });

  it("refuses to reactivate a tenant that is not suspended, or one that does not exist", async () => {
    const result = await newTenant("notsusp");
    if (!result.ok) throw new Error("create failed");
    expect(await reactivateTenant({ tenantId: result.tenantId, reason: "No" }, actor)).toEqual({
      ok: false,
      error: "invalid_state",
    });
    expect(await suspendTenant({ tenantId: randomUUID(), reason: "Missing" }, actor)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});
