import "server-only";
import { Prisma, type TenantStatus } from "@/generated/prisma/client";
import { systemDb } from "@/server/db";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { normaliseEmail } from "@/modules/platform/auth/service";
import { sendAccessEmail, type AccessInvite } from "@/modules/platform/users/access-email";
import { notify } from "@/modules/platform/notifications/service";
import { provisionSystemRoles, syncPermissionCatalogue } from "@/modules/platform/rbac/provision";
import {
  ALL_SWITCHES,
  effectiveSwitches,
  isSwitchKey,
  missingRequirement,
  switchName,
  type SwitchKey,
} from "@/modules/platform/features/catalogue";
import { checkSlug, type SlugProblem } from "./slug";

/**
 * Tenant management for platform super administrators (US-101, US-102).
 * Callers must have checked that the actor is a platform administrator. Platform
 * administration works across tenants by design, so it uses the system view (`systemDb`).
 */

const ORG_ADMIN_ROLE = "org_admin";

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

export type CreateTenantResult =
  | { ok: true; tenantId: string; invite: AccessInvite; emailDelivered: boolean }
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

  let created: { tenantId: string; userId: string };
  try {
    created = await systemDb.$transaction(
      async (tx) => {
        const tenant = await tx.tenant.create({ data: { slug, name, status: "TRIAL" } });
        await tx.organisation.create({
          data: { tenantId: tenant.id, name: input.organisationName.trim() },
        });

        // New customers start with everything; switch features off on the tenant's page.
        await tx.tenantFeature.createMany({
          data: ALL_SWITCHES.map((key) => ({ tenantId: tenant.id, key })),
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
        await notify(
          {
            tenantId: tenant.id,
            recipientUserIds: [user.id],
            actorUserId: actor.actorUserId,
            type: "platform.tenant_created",
            title: `You were added to ${name}`,
            body: "You are its Organisation Administrator. Start by inviting your colleagues.",
            link: "/app/people",
          },
          tx,
        );
        return { tenantId: tenant.id, userId: user.id };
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
    actor,
  });
  return { ok: true, tenantId: created.tenantId, ...sent };
}

async function inviteTenantAdmin(input: {
  tenantId: string;
  userId: string;
  actor: Actor;
}): Promise<{ invite: AccessInvite; emailDelivered: boolean }> {
  const sent = await sendAccessEmail({
    tenantId: input.tenantId,
    userId: input.userId,
    invitedBy: null,
    asAdministrator: true,
  });
  await writeAudit({
    action: "platform.tenant_admin_invited",
    tenantId: input.tenantId,
    actorUserId: input.actor.actorUserId,
    entityType: "User",
    entityId: input.userId,
    metadata: sent,
    ipAddress: input.actor.ipAddress,
  });
  return sent;
}
/** Re-send the set-up link to a tenant member who has not chosen a password yet. */
export async function resendAdminSetupLink(
  input: { tenantId: string; userId: string },
  actor: Actor,
): Promise<{ ok: true; emailDelivered: boolean } | { ok: false }> {
  const membership = await systemDb.membership.findUnique({
    where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
    include: { user: true },
  });
  if (!membership || membership.user.passwordHash !== null) return { ok: false };
  const sent = await inviteTenantAdmin({ ...input, actor });
  return { ok: true, emailDelivered: sent.emailDelivered };
}

// ─────────────────────────────────────────────────────────────
// Read
// ─────────────────────────────────────────────────────────────

export async function listTenants() {
  const tenants = await systemDb.tenant.findMany({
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
  const tenant = await systemDb.tenant.findUnique({
    where: { id: tenantId },
    include: {
      organisations: { select: { id: true, name: true }, orderBy: { name: "asc" } },
      features: { select: { key: true } },
      _count: { select: { memberships: true } },
    },
  });
  if (!tenant) return null;

  const admins = await systemDb.membership.findMany({
    where: { tenantId, roles: { some: { role: { key: ORG_ADMIN_ROLE } } } },
    include: {
      user: {
        select: { id: true, email: true, displayName: true, status: true, passwordHash: true },
      },
    },
    orderBy: { createdAt: "asc" },
  });

  const history = await systemDb.auditEvent.findMany({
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
    features: [...effectiveSwitches(tenant.features.map((f) => f.key))],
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
      detail: h.action === FEATURES_CHANGED ? featureChangeText(h.metadata) : null,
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
  return systemDb.$transaction(async (tx) => {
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
  return systemDb.$transaction(async (tx) => {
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

// ─────────────────────────────────────────────────────────────
// Features (US-122, US-123)
// ─────────────────────────────────────────────────────────────

const FEATURES_CHANGED = "platform.tenant_features_changed";

function featureChangeText(metadata: unknown): string {
  const m = (metadata ?? {}) as { switchedOn?: string[]; switchedOff?: string[] };
  const part = (label: string, names?: string[]) =>
    names?.length ? `${label}: ${names.join(", ")}` : null;
  return [part("on", m.switchedOn), part("off", m.switchedOff)].filter(Boolean).join("; ");
}

export type SetFeaturesResult =
  | { ok: true; changed: boolean }
  | { ok: false; error: "not_found" }
  | { ok: false; error: "missing_requirement"; key: SwitchKey; requires: SwitchKey };

/**
 * Give a tenant exactly these features and options. Nothing the tenant recorded is
 * deleted. Options whose feature is off are dropped from the choice. The tenant row is
 * locked, as the tenant's own changes do, so a change never runs half with the old
 * switches and half with the new ones.
 */
export async function setTenantFeatures(
  input: { tenantId: string; keys: string[] },
  actor: Actor,
): Promise<SetFeaturesResult> {
  const chosen = new Set(input.keys.filter(isSwitchKey));
  for (const key of chosen) {
    const parent = key.split(".")[0];
    if (parent !== key && !chosen.has(parent as SwitchKey)) chosen.delete(key);
  }
  const missing = missingRequirement(chosen);
  if (missing) return { ok: false, error: "missing_requirement", ...missing };

  return systemDb.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<unknown[]>`
      SELECT id FROM "Tenant" WHERE id = ${input.tenantId}::uuid FOR UPDATE`;
    if (locked.length === 0) return { ok: false, error: "not_found" } as const;

    const rows = await tx.tenantFeature.findMany({ where: { tenantId: input.tenantId } });
    const current = new Set(rows.map((r) => r.key));
    const on = ALL_SWITCHES.filter((k) => chosen.has(k) && !current.has(k));
    const off = ALL_SWITCHES.filter((k) => !chosen.has(k) && current.has(k));
    if (on.length + off.length === 0) return { ok: true, changed: false } as const;

    await tx.tenantFeature.createMany({
      data: on.map((key) => ({ tenantId: input.tenantId, key })),
    });
    await tx.tenantFeature.deleteMany({ where: { tenantId: input.tenantId, key: { in: off } } });
    await writeAudit(
      {
        action: FEATURES_CHANGED,
        tenantId: input.tenantId,
        actorUserId: actor.actorUserId,
        entityType: "Tenant",
        entityId: input.tenantId,
        metadata: { switchedOn: on.map(switchName), switchedOff: off.map(switchName) },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    return { ok: true, changed: true } as const;
  });
}
