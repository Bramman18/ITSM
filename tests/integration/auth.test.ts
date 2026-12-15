/**
 * Integration tests for sign-in, sessions, set-up links and tenant selection.
 * They run against the real database (DATABASE_URL) and clean up after themselves.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { AUTH_POLICY } from "@/modules/platform/auth/policy";
import { hashToken } from "@/modules/platform/auth/tokens";
import {
  bootstrapPlatformAdmin,
  completePasswordSetup,
  describeSetupLink,
  getSessionByToken,
  issuePasswordSetup,
  listAvailableTenants,
  revokeSession,
  signIn,
  switchTenant,
} from "@/modules/platform/auth/service";
import { purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const PASSWORD = "correct horse battery staple";
const client = { ipAddress: "203.0.113.10", userAgent: "vitest" };
const tokenFromLink = (link: string) => new URL(link).searchParams.get("token")!;

async function createActiveUser(name: string) {
  const { userId, link } = await bootstrapPlatformAdmin({ email: email(name), displayName: name });
  await db.user.update({ where: { id: userId }, data: { isPlatformAdmin: false } });
  const result = await completePasswordSetup({
    token: tokenFromLink(link),
    password: PASSWORD,
    ipAddress: null,
  });
  expect(result.ok).toBe(true);
  return userId;
}

let tenantA: string;
let tenantB: string;
let suspendedTenant: string;

beforeAll(async () => {
  const make = (slug: string, status: "ACTIVE" | "SUSPENDED" = "ACTIVE") =>
    db.tenant.create({ data: { slug: `${slug}-${RUN}`, name: `${slug} ${RUN}`, status } });
  tenantA = (await make("alpha")).id;
  tenantB = (await make("beta")).id;
  suspendedTenant = (await make("gamma", "SUSPENDED")).id;
});

afterAll(async () => {
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  const ids = users.map((u) => u.id);
  await purgeAuditEvents({ actorUserId: { in: ids } });
  await purgeAuditEvents({ entityId: { in: ids } });
  await purgeAuditEvents({
    metadata: { path: ["email"], string_ends_with: `-${RUN}@${DOMAIN}` },
  });
  await db.user.deleteMany({ where: { id: { in: ids } } });
  await db.tenant.deleteMany({ where: { slug: { endsWith: `-${RUN}` } } });
  await db.$disconnect();
});

describe("platform super administrator bootstrap (US-117)", () => {
  it("creates an invited platform admin without a password and issues a set-up link", async () => {
    const {
      userId,
      link,
      email: sent,
    } = await bootstrapPlatformAdmin({
      email: `  Admin-${RUN}@${DOMAIN.toUpperCase()} `,
      displayName: "Admin",
    });
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.email).toBe(email("admin"));
    expect(user.isPlatformAdmin).toBe(true);
    expect(user.status).toBe("INVITED");
    expect(user.passwordHash).toBeNull();
    expect(link).toContain("/set-password?token=");
    expect(sent).toEqual({ delivered: false, reason: "not_configured" });

    const audit = await db.auditEvent.findFirst({
      where: { action: "platform.admin_bootstrapped", entityId: userId },
    });
    expect(audit).not.toBeNull();
  });

  it("cancels the earlier link when run again", async () => {
    const first = await bootstrapPlatformAdmin({ email: email("rerun"), displayName: "Re" });
    const second = await bootstrapPlatformAdmin({ email: email("rerun"), displayName: "Re" });
    expect(await describeSetupLink(tokenFromLink(first.link))).toBeNull();
    expect(await describeSetupLink(tokenFromLink(second.link))).toEqual({ email: email("rerun") });
  });
});

describe("set-up links (US-106)", () => {
  it("rejects weak passwords and keeps the link usable", async () => {
    const { link } = await bootstrapPlatformAdmin({ email: email("weak"), displayName: "Weak" });
    const token = tokenFromLink(link);
    const result = await completePasswordSetup({ token, password: "short", ipAddress: null });
    expect(result).toMatchObject({ ok: false, reason: "weak_password" });
    expect(await describeSetupLink(token)).not.toBeNull();
  });

  it("sets an Argon2id hash, activates the account and works only once", async () => {
    const { userId, link } = await bootstrapPlatformAdmin({
      email: email("once"),
      displayName: "Once",
    });
    const token = tokenFromLink(link);

    expect(await completePasswordSetup({ token, password: PASSWORD, ipAddress: null })).toEqual({
      ok: true,
      userId,
    });
    const user = await db.user.findUniqueOrThrow({ where: { id: userId } });
    expect(user.status).toBe("ACTIVE");
    expect(user.passwordHash?.startsWith("$argon2id$")).toBe(true);

    expect(await completePasswordSetup({ token, password: PASSWORD, ipAddress: null })).toEqual({
      ok: false,
      reason: "invalid_link",
    });
  });

  it("rejects expired and unknown links", async () => {
    const userId = await createActiveUser("expired");
    const token = await issuePasswordSetup(userId, new Date(Date.now() - 8 * 86_400_000));
    expect(await describeSetupLink(token)).toBeNull();
    expect(await describeSetupLink("not-a-real-token")).toBeNull();
  });

  it("stores only a hash of the link token", async () => {
    const userId = await createActiveUser("hashonly");
    const token = await issuePasswordSetup(userId);
    expect(await db.authToken.findUnique({ where: { tokenHash: token } })).toBeNull();
    expect(
      await db.authToken.findUnique({ where: { tokenHash: hashToken(token) } }),
    ).not.toBeNull();
  });
});

describe("sign in and sign out (US-107)", () => {
  it("gives the same answer for an unknown email and a wrong password", async () => {
    await createActiveUser("same");
    const unknown = await signIn({ email: email("nobody"), password: PASSWORD, ...client });
    const wrong = await signIn({
      email: email("same"),
      password: "wrong password here",
      ...client,
    });
    expect(unknown).toEqual({ ok: false, reason: "invalid_credentials" });
    expect(wrong).toEqual({ ok: false, reason: "invalid_credentials" });
  });

  it("does not let an invited user (no password yet) sign in", async () => {
    await bootstrapPlatformAdmin({ email: email("invited"), displayName: "Invited" });
    expect(await signIn({ email: email("invited"), password: PASSWORD, ...client })).toEqual({
      ok: false,
      reason: "invalid_credentials",
    });
  });

  it("creates a server-side session stored as a hash, audited with IP", async () => {
    const userId = await createActiveUser("ok");
    const result = await signIn({
      email: email("ok").toUpperCase(),
      password: PASSWORD,
      ...client,
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const session = await db.session.findUniqueOrThrow({
      where: { tokenHash: hashToken(result.sessionToken) },
    });
    expect(session.userId).toBe(userId);
    expect(session.ipAddress).toBe(client.ipAddress);
    const hours = (session.expiresAt.getTime() - session.createdAt.getTime()) / 3_600_000;
    expect(hours).toBe(AUTH_POLICY.sessionAbsoluteHours);

    const audit = await db.auditEvent.findFirst({
      where: { action: "auth.sign_in", actorUserId: userId },
    });
    expect(audit?.ipAddress).toBe(client.ipAddress);
  });

  it("locks the account after repeated failures, even for the right password", async () => {
    const userId = await createActiveUser("lock");
    for (let i = 1; i < AUTH_POLICY.maxFailedSignIns; i++) {
      expect(
        (await signIn({ email: email("lock"), password: "wrong password here", ...client })).ok,
      ).toBe(false);
    }
    expect(
      await signIn({ email: email("lock"), password: "wrong password here", ...client }),
    ).toEqual({
      ok: false,
      reason: "locked",
    });
    expect(await signIn({ email: email("lock"), password: PASSWORD, ...client })).toEqual({
      ok: false,
      reason: "locked",
    });
    const locked = await db.auditEvent.findFirst({
      where: { action: "auth.account_locked", actorUserId: userId },
    });
    expect(locked).not.toBeNull();
  });

  it("revokes the session on sign-out", async () => {
    await createActiveUser("out");
    const result = await signIn({ email: email("out"), password: PASSWORD, ...client });
    if (!result.ok) throw new Error("sign-in failed");
    expect(await getSessionByToken(result.sessionToken)).not.toBeNull();
    await revokeSession(result.sessionToken, null);
    expect(await getSessionByToken(result.sessionToken)).toBeNull();
  });

  it("ends the session after the idle timeout", async () => {
    await createActiveUser("idle");
    const result = await signIn({ email: email("idle"), password: PASSWORD, ...client });
    if (!result.ok) throw new Error("sign-in failed");
    const later = new Date(Date.now() + (AUTH_POLICY.sessionIdleMinutes + 1) * 60_000);
    expect(await getSessionByToken(result.sessionToken, later)).toBeNull();
  });

  it("ends existing sessions when a new password is set", async () => {
    const userId = await createActiveUser("reset");
    const result = await signIn({ email: email("reset"), password: PASSWORD, ...client });
    if (!result.ok) throw new Error("sign-in failed");
    const token = await issuePasswordSetup(userId);
    await completePasswordSetup({ token, password: "another long passphrase 42", ipAddress: null });
    expect(await getSessionByToken(result.sessionToken)).toBeNull();
  });
});

describe("tenant selection (US-108)", () => {
  async function member(userId: string, tenantId: string) {
    await db.membership.create({ data: { userId, tenantId, status: "ACTIVE" } });
  }

  it("selects the tenant automatically when the user has exactly one", async () => {
    const userId = await createActiveUser("single");
    await member(userId, tenantA);
    await member(userId, suspendedTenant); // suspended tenants don't count
    const result = await signIn({ email: email("single"), password: PASSWORD, ...client });
    if (!result.ok) throw new Error("sign-in failed");
    const session = await getSessionByToken(result.sessionToken);
    expect(session?.tenant?.id).toBe(tenantA);
  });

  it("lets a multi-tenant user choose only their own active tenants", async () => {
    const userId = await createActiveUser("multi");
    await member(userId, tenantA);
    await member(userId, tenantB);
    await member(userId, suspendedTenant);
    expect((await listAvailableTenants(userId)).map((t) => t.id).sort()).toEqual(
      [tenantA, tenantB].sort(),
    );

    const result = await signIn({ email: email("multi"), password: PASSWORD, ...client });
    if (!result.ok) throw new Error("sign-in failed");
    const session = await getSessionByToken(result.sessionToken);
    expect(session?.tenant).toBeNull();

    const base = { sessionId: session!.id, userId, ipAddress: null };
    expect(await switchTenant({ ...base, tenantId: tenantB })).toBe(true);
    expect((await getSessionByToken(result.sessionToken))?.tenant?.id).toBe(tenantB);

    expect(await switchTenant({ ...base, tenantId: suspendedTenant })).toBe(false);
  });

  it("refuses to switch into a tenant the user does not belong to", async () => {
    const userId = await createActiveUser("outsider");
    await member(userId, tenantA);
    const result = await signIn({ email: email("outsider"), password: PASSWORD, ...client });
    if (!result.ok) throw new Error("sign-in failed");
    const session = await getSessionByToken(result.sessionToken);
    expect(
      await switchTenant({ sessionId: session!.id, userId, tenantId: tenantB, ipAddress: null }),
    ).toBe(false);
    expect((await getSessionByToken(result.sessionToken))?.tenant?.id).toBe(tenantA);
    const denied = await db.auditEvent.findFirst({
      where: { action: "auth.tenant_switch_denied", actorUserId: userId },
    });
    expect(denied).not.toBeNull();
  });
});
