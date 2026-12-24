import "server-only";
import { db, systemDb, withTenant } from "@/server/db";
import { env } from "@/server/env";
import { sendEmail, type EmailResult } from "@/server/email";
import { writeAudit } from "@/modules/platform/audit/audit";
import { permissionAvailable, type SwitchKey } from "@/modules/platform/features/catalogue";
import { tenantSwitches } from "@/modules/platform/features/service";
import {
  checkPasswordStrength,
  hashPassword,
  verifyAgainstDummy,
  verifyPassword,
  type PasswordProblem,
} from "./password";
import {
  AUTH_POLICY,
  afterFailedSignIn,
  isLocked,
  sessionExpiry,
  sessionState,
  shouldTouchSession,
} from "./policy";
import { generateToken, hashToken } from "./tokens";

const ACTIVE_TENANT_STATUSES = ["TRIAL", "ACTIVE"] as const;

export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

interface ClientInfo {
  ipAddress: string | null;
  userAgent: string | null;
}

// ─────────────────────────────────────────────────────────────
// Sign-in
// ─────────────────────────────────────────────────────────────

export type SignInResult =
  | { ok: true; sessionToken: string; userId: string }
  | { ok: false; reason: "invalid_credentials" | "locked" };

export async function signIn(
  input: { email: string; password: string } & ClientInfo,
  now = new Date(),
): Promise<SignInResult> {
  const email = normaliseEmail(input.email);
  const user = await db.user.findUnique({ where: { email } });

  if (!user || !user.passwordHash || user.status === "DISABLED" || user.status === "INVITED") {
    await verifyAgainstDummy(input.password);
    await writeAudit({
      action: "auth.sign_in_failed",
      actorUserId: user?.id,
      metadata: { email, reason: user ? `status_${user.status.toLowerCase()}` : "unknown_email" },
      ipAddress: input.ipAddress,
    });
    return { ok: false, reason: "invalid_credentials" };
  }

  if (isLocked(user.lockedUntil, now)) {
    await writeAudit({
      action: "auth.sign_in_blocked_locked",
      actorUserId: user.id,
      ipAddress: input.ipAddress,
    });
    return { ok: false, reason: "locked" };
  }

  if (!(await verifyPassword(user.passwordHash, input.password))) {
    const next = afterFailedSignIn(user.failedLogins, now);
    await db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: next });
      await writeAudit(
        {
          action: next.lockedUntil ? "auth.account_locked" : "auth.sign_in_failed",
          actorUserId: user.id,
          metadata: { reason: "wrong_password" },
          ipAddress: input.ipAddress,
        },
        tx,
      );
    });
    return { ok: false, reason: next.lockedUntil ? "locked" : "invalid_credentials" };
  }

  // Success: pick the tenant automatically when the user has exactly one.
  const tenants = await listAvailableTenants(user.id);
  const sessionToken = generateToken();

  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: { failedLogins: 0, lockedUntil: null, lastLoginAt: now, status: "ACTIVE" },
    });
    await tx.session.create({
      data: {
        userId: user.id,
        tenantId: tenants.length === 1 ? tenants[0].id : null,
        tokenHash: hashToken(sessionToken),
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
        createdAt: now,
        lastSeenAt: now,
        expiresAt: sessionExpiry(now),
      },
    });
    await writeAudit(
      {
        action: "auth.sign_in",
        actorUserId: user.id,
        tenantId: tenants.length === 1 ? tenants[0].id : null,
        metadata: { userAgent: input.userAgent },
        ipAddress: input.ipAddress,
      },
      tx,
    );
  });

  return { ok: true, sessionToken, userId: user.id };
}

// ─────────────────────────────────────────────────────────────
// Sessions
// ─────────────────────────────────────────────────────────────

export async function getSessionByToken(token: string, now = new Date()) {
  const session = await db.session.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true, tenant: true },
  });
  if (!session) return null;

  const state = sessionState(session, now);
  if (state !== "active") return null;

  if (session.user.status !== "ACTIVE") return null;

  // A tenant suspended after sign-in no longer counts as the active tenant.
  const tenantActive =
    session.tenant !== null &&
    (ACTIVE_TENANT_STATUSES as readonly string[]).includes(session.tenant.status);

  if (shouldTouchSession(session.lastSeenAt, now)) {
    await db.session.update({ where: { id: session.id }, data: { lastSeenAt: now } });
  }

  return { ...session, tenant: tenantActive ? session.tenant : null };
}

export async function revokeSession(token: string, ipAddress: string | null): Promise<void> {
  const session = await db.session.findUnique({ where: { tokenHash: hashToken(token) } });
  if (!session || session.revokedAt) return;
  await db.$transaction(async (tx) => {
    await tx.session.update({ where: { id: session.id }, data: { revokedAt: new Date() } });
    await writeAudit(
      {
        action: "auth.sign_out",
        actorUserId: session.userId,
        tenantId: session.tenantId,
        ipAddress,
      },
      tx,
    );
  });
}

// ─────────────────────────────────────────────────────────────
// Tenant selection
// ─────────────────────────────────────────────────────────────

/**
 * Tenants where both the membership and the tenant are active. Looks across
 * tenants by design (system view): the user's own memberships only.
 */
export async function listAvailableTenants(userId: string) {
  const memberships = await systemDb.membership.findMany({
    where: {
      userId,
      status: "ACTIVE",
      tenant: { status: { in: [...ACTIVE_TENANT_STATUSES] } },
    },
    select: { tenant: { select: { id: true, name: true, slug: true } } },
    orderBy: { tenant: { name: "asc" } },
  });
  return memberships.map((m) => m.tenant);
}

export async function switchTenant(input: {
  sessionId: string;
  userId: string;
  tenantId: string;
  ipAddress: string | null;
}): Promise<boolean> {
  const allowed = (await listAvailableTenants(input.userId)).some((t) => t.id === input.tenantId);
  if (!allowed) {
    await writeAudit({
      action: "auth.tenant_switch_denied",
      actorUserId: input.userId,
      metadata: { requestedTenantId: input.tenantId },
      ipAddress: input.ipAddress,
    });
    return false;
  }
  await db.$transaction(async (tx) => {
    await tx.session.update({ where: { id: input.sessionId }, data: { tenantId: input.tenantId } });
    await writeAudit(
      {
        action: "auth.tenant_switched",
        actorUserId: input.userId,
        tenantId: input.tenantId,
        ipAddress: input.ipAddress,
      },
      tx,
    );
  });
  return true;
}

/**
 * Role names and permission keys the user holds in a tenant. `member` is false when
 * they have no active membership there (none, or suspended). Permissions of features the
 * tenant does not have are left out, so every page, action and menu item that checks a
 * permission is switched off with the feature (US-122).
 */
export async function getTenantAccess(userId: string, tenantId: string) {
  const { membership, features } = await withTenant(tenantId, async (tx) => ({
    membership: await tx.membership.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
      include: {
        roles: {
          include: { role: { include: { permissions: { include: { permission: true } } } } },
        },
      },
    }),
    features: await tenantSwitches(tx, tenantId),
  }));
  if (!membership || membership.status !== "ACTIVE") {
    return { member: false, roles: [], permissions: [], features: new Set<SwitchKey>() };
  }
  const roles = membership.roles.map((r) => r.role.name).sort();
  const permissions = [
    ...new Set(membership.roles.flatMap((r) => r.role.permissions.map((p) => p.permission.key))),
  ]
    .filter((p) => permissionAvailable(p, features))
    .sort();
  return { member: true, roles, permissions, features };
}

// ─────────────────────────────────────────────────────────────
// Password links: set-up (invitations) and reset (forgotten password)
// ─────────────────────────────────────────────────────────────

export type PasswordLinkPurpose = "PASSWORD_SETUP" | "PASSWORD_RESET";

export function passwordSetupUrl(token: string): string {
  return `${env.APP_URL}/set-password?token=${encodeURIComponent(token)}`;
}

export function passwordResetUrl(token: string): string {
  return `${env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`;
}

function linkLifetimeMs(purpose: PasswordLinkPurpose): number {
  return purpose === "PASSWORD_SETUP"
    ? AUTH_POLICY.setupLinkValidDays * 86_400_000
    : AUTH_POLICY.resetLinkValidMinutes * 60_000;
}

/** Issue a new single-use link, cancelling earlier unused links of the same purpose. */
export async function issuePasswordLink(
  userId: string,
  purpose: PasswordLinkPurpose,
  now = new Date(),
): Promise<string> {
  const token = generateToken();
  await db.$transaction([
    db.authToken.updateMany({
      where: { userId, purpose, usedAt: null },
      data: { usedAt: now },
    }),
    db.authToken.create({
      data: {
        userId,
        purpose,
        tokenHash: hashToken(token),
        createdAt: now,
        expiresAt: new Date(now.getTime() + linkLifetimeMs(purpose)),
      },
    }),
  ]);
  return token;
}

export function issuePasswordSetup(userId: string, now = new Date()): Promise<string> {
  return issuePasswordLink(userId, "PASSWORD_SETUP", now);
}

async function findUsableLink(token: string, purpose: PasswordLinkPurpose, now: Date) {
  const record = await db.authToken.findUnique({
    where: { tokenHash: hashToken(token) },
    include: { user: true },
  });
  if (
    !record ||
    record.purpose !== purpose ||
    record.usedAt ||
    record.expiresAt <= now ||
    record.user.status === "DISABLED" ||
    record.user.status === "LOCKED"
  ) {
    return null;
  }
  return record;
}

/** For the set/reset password pages: is the link usable, and for which email? */
export async function describePasswordLink(
  token: string,
  purpose: PasswordLinkPurpose,
  now = new Date(),
) {
  const record = await findUsableLink(token, purpose, now);
  return record ? { email: record.user.email } : null;
}

export function describeSetupLink(token: string, now = new Date()) {
  return describePasswordLink(token, "PASSWORD_SETUP", now);
}

export type SetPasswordResult =
  | { ok: true; userId: string }
  | { ok: false; reason: "invalid_link" }
  | { ok: false; reason: "weak_password"; problems: PasswordProblem[] };

export async function completePasswordLink(
  input: {
    token: string;
    password: string;
    ipAddress: string | null;
    purpose: PasswordLinkPurpose;
  },
  now = new Date(),
): Promise<SetPasswordResult> {
  const record = await findUsableLink(input.token, input.purpose, now);
  if (!record) return { ok: false, reason: "invalid_link" };

  const problems = checkPasswordStrength(input.password, record.user.email);
  if (problems.length > 0) return { ok: false, reason: "weak_password", problems };

  const passwordHash = await hashPassword(input.password);

  const consumed = await db.$transaction(async (tx) => {
    // Conditional update makes the token single-use even under concurrent requests.
    const { count } = await tx.authToken.updateMany({
      where: { id: record.id, usedAt: null },
      data: { usedAt: now },
    });
    if (count === 0) return false;
    // Any other outstanding link (set-up or reset) stops working once a password is chosen.
    await tx.authToken.updateMany({
      where: { userId: record.userId, usedAt: null },
      data: { usedAt: now },
    });
    await tx.user.update({
      where: { id: record.userId },
      data: {
        passwordHash,
        // Accepting an invitation activates the account; other statuses are left alone.
        status: record.user.status === "INVITED" ? "ACTIVE" : record.user.status,
        failedLogins: 0,
        lockedUntil: null,
      },
    });
    // A new password ends every existing session.
    await tx.session.updateMany({
      where: { userId: record.userId, revokedAt: null },
      data: { revokedAt: now },
    });
    await writeAudit(
      {
        action: input.purpose === "PASSWORD_SETUP" ? "auth.password_set" : "auth.password_reset",
        actorUserId: record.userId,
        ipAddress: input.ipAddress,
      },
      tx,
    );
    return true;
  });

  return consumed ? { ok: true, userId: record.userId } : { ok: false, reason: "invalid_link" };
}

export function completePasswordSetup(
  input: { token: string; password: string; ipAddress: string | null },
  now = new Date(),
): Promise<SetPasswordResult> {
  return completePasswordLink({ ...input, purpose: "PASSWORD_SETUP" }, now);
}

// ─────────────────────────────────────────────────────────────
// Platform super administrator bootstrap
// ─────────────────────────────────────────────────────────────

export async function bootstrapPlatformAdmin(input: {
  email: string;
  displayName: string;
}): Promise<{ userId: string; link: string; email: EmailResult }> {
  const email = normaliseEmail(input.email);
  const user = await db.user.upsert({
    where: { email },
    update: { isPlatformAdmin: true, displayName: input.displayName },
    create: { email, displayName: input.displayName, isPlatformAdmin: true, status: "INVITED" },
  });

  const token = await issuePasswordSetup(user.id);
  const link = passwordSetupUrl(token);

  await writeAudit({
    action: "platform.admin_bootstrapped",
    entityType: "User",
    entityId: user.id,
    metadata: { email },
  });

  const emailResult = await sendEmail({
    to: email,
    subject: "Set up your Nexora administrator account",
    text: [
      `Hello ${input.displayName},`,
      "",
      "A Nexora platform administrator account has been set up for you.",
      `Choose your password here (the link works once and expires in ${AUTH_POLICY.setupLinkValidDays} days):`,
      "",
      link,
      "",
      "If you did not expect this email, you can ignore it.",
    ].join("\n"),
  });

  return { userId: user.id, link, email: emailResult };
}
