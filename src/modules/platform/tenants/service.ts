import "server-only";
import { Prisma, type TenantStatus } from "@/generated/prisma/client";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { sendEmail } from "@/server/email";
import { writeAudit } from "@/modules/platform/audit/audit";
import { AUTH_POLICY } from "@/modules/platform/auth/policy";
import {
  issuePasswordSetup,
  normaliseEmail,
  passwordSetupUrl,
} from "@/modules/platform/auth/service";
import { provisionSystemRoles, syncPermissionCatalogue } from "@/modules/platform/rbac/provision";
import { checkSlug, type SlugProblem } from "./slug";

/**
 * Tenant management for platform super administrators (US-101, US-102).
 * Callers must have checked that the actor is a platform administrator.
 */

const ORG_ADMIN_ROLE = "org_admin";

interface Actor {
  actorUserId: string;
  ipAddress: string | null;
}

// ─────────────────────────────────────────────────────────────
// Create
// ─────────────────────────────────────────────────────────────

export interface CreateTenantInput {
  name: string;
  slug: string;
  organisationName: string;
  adminName: string;
  adminEmail: string;
}

export type AdminInvite = "setup_link_sent" | "access_email_sent";

export type CreateTenantResult =
  | { ok: true; tenantId: string; invite: AdminInvite; emailDelivered: boolean }
  | { ok: false; error: "slug_taken" }
  | { ok: false; error: "slug_invalid"; problem: SlugProblem };

export async function createTenant(
  input: CreateTenantInput,
  actor: Actor,
): Promise<CreateTenantResult> {
  const slug = input.slug.trim().toLowerCase();
  const problem = checkSlug(slug);
  if (problem) return { ok: false, error: "slug_invalid", problem };

  const adminEmail = normaliseEmail(input.adminEmail);
  const name = input.name.trim();

  let created: { tenantId: string; userId: string; userHasPassword: boolean };
  try {
    created = await db.$transaction(
      async (tx) => {
        const tenant = await tx.tenant.create({ data: { slug, name, status: "TRIAL" } });
        await tx.organisation.create({
          data: { tenantId: tenant.id, name: input.organisationName.trim() },
        });

        await syncPermissionCatalogue(tx);
        await provisionSystemRoles(tx, tenant.id);

        // An existing Nexora user keeps their account; they are only added to the tenant.
        const user = await tx.user.upsert({
          where: { email: adminEmail },
          update: {},
          create: { email: adminEmail, displayName: input.adminName.trim(), status: "INVITED" },
        });
        const role = await tx.role.findUniqueOrThrow({
          where: { tenantId_key: { tenantId: tenant.id, key: ORG_ADMIN_ROLE } },
        });
        await tx.membership.create({
          data: {
            tenantId: tenant.id,
            userId: user.id,
            status: "ACTIVE",
            roles: { create: { roleId: role.id } },
          },
        });

        await writeAudit(
          {
            action: "platform.tenant_created",
            tenantId: tenant.id,
            actorUserId: actor.actorUserId,
            entityType: "Tenant",
            entityId: tenant.id,
            metadata: { slug, name, organisationName: input.organisationName.trim(), adminEmail },
            ipAddress: actor.ipAddress,
          },
          tx,
        );
        return {
          tenantId: tenant.id,
          userId: user.id,
          userHasPassword: user.passwordHash !== null,
        };
      },
      { timeout: 15_000 },
    );
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: "slug_taken" };
    }
    throw err;
  }

  const sent = await inviteTenantAdmin({
    tenantId: created.tenantId,
    userId: created.userId,
    hasPassword: created.userHasPassword,
    actor,
  });
  return { ok: true, tenantId: created.tenantId, ...sent };
}

async function inviteTenantAdmin(input: {
  tenantId: string;
  userId: string;
  hasPassword: boolean;
  actor: Actor;
}): Promise<{ invite: AdminInvite; emailDelivered: boolean }> {
  const [tenant, user] = await Promise.all([
    db.tenant.findUniqueOrThrow({ where: { id: input.tenantId } }),
    db.user.findUniqueOrThrow({ where: { id: input.userId } }),
  ]);

  let invite: AdminInvite;
  let text: string[];
  if (input.hasPassword) {
    invite = "access_email_sent";
    text = [
      `Hello ${user.displayName},`,
      "",
      `You are now an administrator of ${tenant.name} in Nexora.`,
      `Sign in with your existing password: ${env.APP_URL}/sign-in`,
    ];
  } else {
    invite = "setup_link_sent";
    const link = passwordSetupUrl(await issuePasswordSetup(user.id));
    text = [
      `Hello ${user.displayName},`,
      "",
      `You have been made the administrator of ${tenant.name} in Nexora.`,
      `Choose your password here (the link works once and expires in ${AUTH_POLICY.setupLinkValidDays} days):`,
      "",
      link,
    ];
  }

  const result = await sendEmail({
    to: user.email,
    subject: `Your Nexora access to ${tenant.name}`,
    text: [...text, "", "If you did not expect this email, you can ignore it."].join("\n"),
  });

  await writeAudit({
    action: "platform.tenant_admin_invited",
    tenantId: tenant.id,
    actorUserId: input.actor.actorUserId,
    entityType: "User",
    entityId: user.id,
    metadata: { invite, emailDelivered: result.delivered },
    ipAddress: input.actor.ipAddress,
  });

  return { invite, emailDelivered: result.delivered };
}

/** Re-send the set-up link to a tenant member who has not chosen a password yet. */
export async function resendAdminSetupLink(
  input: { tenantId: string; userId: string },
  actor: Actor,
): Promise<{ ok: true; emailDelivered: boolean } | { ok: false }> {
  const membership = await db.membership.findUnique({
    where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
    include: { user: true },
  });
  if (!membership || membership.user.passwordHash !== null) return { ok: false };
  const sent = await inviteTenantAdmin({ ...input, hasPassword: false, actor });
  return { ok: true, emailDelivered: sent.emailDelivered };
}

// ─────────────────────────────────────────────────────────────
// Read
// ─────────────────────────────────────────────────────────────

export async function listTenants() {
  const tenants = await db.tenant.findMany({
    orderBy: { createdAt: "desc" },
    include: { _count: { select: { memberships: true } } },
  });
  return tenants.map((t) => ({
    id: t.id,
    name: t.name,
    slug: t.slug,
    status: t.status,
    createdAt: t.createdAt,
    memberCount: t._count.memberships,
  }));
}

export async function getTenantDetail(tenantId: string) {
  const tenant = await db.tenant.findUnique({
    where: { id: tenantId },
    include: {
      organisations: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      _count: { select: { memberships: true } },
    },
  });
  if (!tenant) return null;

  const admins = await db.membership.findMany({
    where: { tenantId, roles: { some: { role: { key: ORG_ADMIN_ROLE } } } },
    include: {
      user: {
        select: { id: true, email: true, displayName: true, status: true, passwordHash: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const history = await db.auditEvent.findMany({
    where: { tenantId, action: { startsWith: "platform." } },
    include: { actor: { select: { email: true } } },
    orderBy: { createdAt: "desc" },
    take: 20,
  });

  return {
    id: tenant.id,
    name: tenant.name,
    slug: tenant.slug,
    status: tenant.status,
    createdAt: tenant.createdAt,
    memberCount: tenant._count.memberships,
    organisations: tenant.organisations,
    admins: admins.map((m) => ({
      userId: m.user.id,
      email: m.user.email,
      displayName: m.user.displayName,
      userStatus: m.user.status,
      awaitingPassword: m.user.passwordHash === null,
    })),
    history: history.map((h) => ({
      id: h.id,
      action: h.action,
      at: h.createdAt,
      actorEmail: h.actor?.email ?? "system",
      reason:
        h.metadata && typeof h.metadata === "object" && "reason" in h.metadata
          ? String((h.metadata as { reason: unknown }).reason)
          : null,
    })),
  };
}

// ─────────────────────────────────────────────────────────────
// Suspend / reactivate
// ─────────────────────────────────────────────────────────────

export type StatusChangeResult = { ok: true } | { ok: false; error: "not_found" | "invalid_state" };

export async function suspendTenant(
  input: { tenantId: string; reason: string },
  actor: Actor,
  now = new Date(),
): Promise<StatusChangeResult> {
  return db.$transaction(async (tx) => {
    const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
    if (!tenant) return { ok: false, error: "not_found" } as const;
    if (tenant.status !== "TRIAL" && tenant.status !== "ACTIVE") {
      return { ok: false, error: "invalid_state" } as const;
    }

    await tx.tenant.update({ where: { id: tenant.id }, data: { status: "SUSPENDED" } });
    // Access stops at once: end every session working in this tenant.
    const { count } = await tx.session.updateMany({
      where: { tenantId: tenant.id, revokedAt: null },
      data: { revokedAt: now },
    });
    await writeAudit(
      {
        action: "platform.tenant_suspended",
        tenantId: tenant.id,
        actorUserId: actor.actorUserId,
        entityType: "Tenant",
        entityId: tenant.id,
        metadata: { reason: input.reason, previousStatus: tenant.status, sessionsEnded: count },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    return { ok: true } as const;
  });
}

export async function reactivateTenant(
  input: { tenantId: string; reason: string },
  actor: Actor,
): Promise<StatusChangeResult> {
  return db.$transaction(async (tx) => {
    const tenant = await tx.tenant.findUnique({ where: { id: input.tenantId } });
    if (!tenant) return { ok: false, error: "not_found" } as const;
    if (tenant.status !== "SUSPENDED") return { ok: false, error: "invalid_state" } as const;

    // Return to the status it had before suspension (a trial stays a trial).
    const lastSuspension = await tx.auditEvent.findFirst({
      where: { tenantId: tenant.id, action: "platform.tenant_suspended" },
      orderBy: { createdAt: "desc" },
    });
    const previous = (lastSuspension?.metadata as { previousStatus?: TenantStatus } | null)
      ?.previousStatus;
    const status: TenantStatus = previous === "TRIAL" ? "TRIAL" : "ACTIVE";

    await tx.tenant.update({ where: { id: tenant.id }, data: { status } });
    await writeAudit(
      {
        action: "platform.tenant_reactivated",
        tenantId: tenant.id,
        actorUserId: actor.actorUserId,
        entityType: "Tenant",
        entityId: tenant.id,
        metadata: { reason: input.reason, newStatus: status },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    return { ok: true } as const;
  });
}
