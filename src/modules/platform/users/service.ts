import "server-only";
import { Prisma } from "@/generated/prisma/client";
import { db, systemDb, withTenant } from "@/server/db";
import { writeAudit, type Actor } from "@/modules/platform/audit/audit";
import { normaliseEmail } from "@/modules/platform/auth/service";
import { notify as addNotification } from "@/modules/platform/notifications/service";
import { sendAccessEmail } from "./access-email";

/**
 * People in a tenant: invitations (US-105) and role assignment (US-111).
 * Every function is scoped to one tenant; callers must have checked the
 * actor's permissions in that tenant.
 */

const ORG_ADMIN_ROLE = "org_admin";

// ─────────────────────────────────────────────────────────────
// Read
// ─────────────────────────────────────────────────────────────

export async function listTenantRoles(tenantId: string) {
  return withTenant(tenantId, (tx) =>
    tx.role.findMany({
      where: { tenantId },
      select: { id: true, key: true, name: true, description: true, isSystem: true },
      orderBy: [{ isSystem: "desc" }, { name: "asc" }],
    }),
  );
}

export type MemberState = "active" | "pending" | "suspended";

export async function listMembers(tenantId: string) {
  const memberships = await withTenant(tenantId, (tx) =>
    tx.membership.findMany({
      where: { tenantId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            passwordHash: true,
            lastLoginAt: true,
          },
        },
        roles: { include: { role: { select: { key: true, name: true } } } },
      },
    }),
  );
  return memberships
    .map((m) => ({
      userId: m.user.id,
      email: m.user.email,
      displayName: m.user.displayName,
      state: memberState(m.status, m.user.passwordHash),
      roles: m.roles.map((r) => r.role).sort((a, b) => a.name.localeCompare(b.name)),
      lastLoginAt: m.user.lastLoginAt,
      joinedAt: m.createdAt,
    }))
    .sort((a, b) => a.displayName.localeCompare(b.displayName));
}

export async function getMember(tenantId: string, userId: string) {
  return withTenant(tenantId, async (tx) => {
    const m = await tx.membership.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            passwordHash: true,
            lastLoginAt: true,
          },
        },
        roles: { include: { role: { select: { key: true, name: true } } } },
      },
    });
    if (!m) return null;
    const history = await tx.auditEvent.findMany({
      where: { tenantId, entityType: "Membership", entityId: m.id },
      include: { actor: { select: { email: true } } },
      orderBy: { createdAt: "desc" },
      take: 20,
    });
    return {
      userId: m.user.id,
      email: m.user.email,
      displayName: m.user.displayName,
      state: memberState(m.status, m.user.passwordHash),
      roleKeys: m.roles.map((r) => r.role.key),
      roles: m.roles.map((r) => r.role).sort((a, b) => a.name.localeCompare(b.name)),
      lastLoginAt: m.user.lastLoginAt,
      joinedAt: m.createdAt,
      history: history.map((h) => ({
        id: h.id,
        action: h.action,
        at: h.createdAt,
        actorEmail: h.actor?.email ?? "system",
        metadata: (h.metadata ?? {}) as Record<string, unknown>,
      })),
    };
  });
}

function memberState(status: string, passwordHash: string | null): MemberState {
  if (status === "SUSPENDED") return "suspended";
  return passwordHash ? "active" : "pending";
}

// ─────────────────────────────────────────────────────────────
// Invite
// ─────────────────────────────────────────────────────────────

export interface InviteInput {
  tenantId: string;
  email: string;
  displayName: string;
  roleKeys: string[];
}

export type InviteResult =
  | { ok: true; userId: string; emailDelivered: boolean }
  | { ok: false; error: "already_member" | "no_roles" | "unknown_role" };

export async function inviteUser(input: InviteInput, actor: Actor): Promise<InviteResult> {
  const roleKeys = [...new Set(input.roleKeys)];
  if (roleKeys.length === 0) return { ok: false, error: "no_roles" };
  const email = normaliseEmail(input.email);

  let created: { userId: string; membershipId: string };
  try {
    created = await withTenant(input.tenantId, async (tx) => {
      const roles = await tx.role.findMany({
        where: { tenantId: input.tenantId, key: { in: roleKeys } },
      });
      if (roles.length !== roleKeys.length) throw new InviteError("unknown_role");

      // An existing Nexora account is reused untouched; only a membership is added.
      const user = await tx.user.upsert({
        where: { email },
        update: {},
        create: { email, displayName: input.displayName.trim(), status: "INVITED" },
      });
      const membership = await tx.membership.create({
        data: {
          tenantId: input.tenantId,
          userId: user.id,
          status: "ACTIVE",
          roles: { create: roles.map((r) => ({ roleId: r.id })) },
        },
      });
      await writeAudit(
        {
          action: "user.invited",
          tenantId: input.tenantId,
          actorUserId: actor.actorUserId,
          entityType: "Membership",
          entityId: membership.id,
          metadata: { email, roles: roleKeys.sort() },
          ipAddress: actor.ipAddress,
        },
        tx,
      );
      const tenant = await tx.tenant.findUniqueOrThrow({ where: { id: input.tenantId } });
      await addNotification(
        {
          tenantId: input.tenantId,
          recipientUserIds: [user.id],
          actorUserId: actor.actorUserId,
          type: "user.invited",
          title: `You were added to ${tenant.name}`,
          body: `Your roles: ${roleNames(roles)}.`,
          link: "/app",
        },
        tx,
      );
      return { userId: user.id, membershipId: membership.id };
    });
  } catch (err) {
    if (err instanceof InviteError) return { ok: false, error: err.code };
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002") {
      return { ok: false, error: "already_member" };
    }
    throw err;
  }

  const sent = await notify(
    input.tenantId,
    created.userId,
    actor,
    roleKeys.includes(ORG_ADMIN_ROLE),
  );
  return { ok: true, userId: created.userId, emailDelivered: sent.emailDelivered };
}

class InviteError extends Error {
  constructor(readonly code: "unknown_role") {
    super(code);
  }
}

async function notify(tenantId: string, userId: string, actor: Actor, asAdministrator: boolean) {
  const inviter = await db.user.findUnique({
    where: { id: actor.actorUserId },
    select: { displayName: true },
  });
  return sendAccessEmail({
    tenantId,
    userId,
    invitedBy: inviter?.displayName ?? null,
    asAdministrator,
  });
}

/** Pending = member of this tenant who has not set a password yet. */
async function findPending(tenantId: string, userId: string) {
  const m = await withTenant(tenantId, (tx) =>
    tx.membership.findUnique({
      where: { tenantId_userId: { tenantId, userId } },
      include: { user: true, roles: { include: { role: true } } },
    }),
  );
  if (!m || m.user.passwordHash !== null) return null;
  return m;
}

export async function resendInvitation(
  input: { tenantId: string; userId: string },
  actor: Actor,
): Promise<{ ok: true; emailDelivered: boolean } | { ok: false }> {
  const m = await findPending(input.tenantId, input.userId);
  if (!m) return { ok: false };
  const sent = await notify(
    input.tenantId,
    input.userId,
    actor,
    m.roles.some((r) => r.role.key === ORG_ADMIN_ROLE),
  );
  await writeAudit({
    action: "user.invitation_resent",
    tenantId: input.tenantId,
    actorUserId: actor.actorUserId,
    entityType: "Membership",
    entityId: m.id,
    metadata: { emailDelivered: sent.emailDelivered },
    ipAddress: actor.ipAddress,
  });
  return { ok: true, emailDelivered: sent.emailDelivered };
}

/**
 * Cancel a pending invitation: removes the membership. If the person belongs
 * nowhere else, their unused set-up links are voided so the email no longer works.
 */
export async function cancelInvitation(
  input: { tenantId: string; userId: string },
  actor: Actor,
  now = new Date(),
): Promise<{ ok: boolean }> {
  const m = await findPending(input.tenantId, input.userId);
  if (!m) return { ok: false };
  const refused = await withTenant(input.tenantId, async (tx) => {
    if (
      m.roles.some((r) => r.role.key === ORG_ADMIN_ROLE) &&
      !(await otherAdminExists(tx, input.tenantId, m.id))
    ) {
      return true;
    }
    await tx.membership.delete({ where: { id: m.id } });
    await writeAudit(
      {
        action: "user.invitation_cancelled",
        tenantId: input.tenantId,
        actorUserId: actor.actorUserId,
        entityType: "Membership",
        entityId: m.id,
        metadata: { email: m.user.email },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    return false;
  });
  if (refused) return { ok: false };

  await endAccessIfUnattached(m.user, now);
  return { ok: true };
}

/**
 * After someone leaves a tenant: if they now belong to no tenant (and are not a
 * platform administrator), void their unused links and end their sessions.
 * Memberships in other tenants are invisible inside one tenant's context, so this
 * check needs the system view.
 */
async function endAccessIfUnattached(
  user: { id: string; isPlatformAdmin: boolean },
  now: Date,
): Promise<void> {
  if (user.isPlatformAdmin) return;
  await systemDb.$transaction(async (tx) => {
    const remaining = await tx.membership.count({ where: { userId: user.id } });
    if (remaining > 0) return;
    await tx.authToken.updateMany({
      where: { userId: user.id, usedAt: null },
      data: { usedAt: now },
    });
    await tx.session.updateMany({
      where: { userId: user.id, revokedAt: null },
      data: { revokedAt: now },
    });
  });
}

// ─────────────────────────────────────────────────────────────
// Suspend, reactivate, remove (US-121)
// ─────────────────────────────────────────────────────────────

export type MemberChange = "suspend" | "reactivate" | "remove";

export type MemberChangeResult =
  { ok: true } | { ok: false; error: "not_found" | "invalid_state" | "self" | "last_admin" };

const CHANGE: Record<
  MemberChange,
  { from: MemberState[]; audit: "user.suspended" | "user.reactivated" | "user.removed" }
> = {
  suspend: { from: ["active"], audit: "user.suspended" },
  reactivate: { from: ["suspended"], audit: "user.reactivated" },
  remove: { from: ["active", "suspended"], audit: "user.removed" },
};

/**
 * Suspend, reactivate or remove a member. Pending invitations are cancelled with
 * `cancelInvitation` instead. Callers must have checked `user:manage`.
 */
export async function changeMember(
  input: { tenantId: string; userId: string; change: MemberChange; reason: string },
  actor: Actor,
  now = new Date(),
): Promise<MemberChangeResult> {
  const reason = input.reason.trim();
  if (input.userId === actor.actorUserId) return { ok: false, error: "self" };

  const result = await withTenant(input.tenantId, async (tx) => {
    // Serialise with role changes, so the last administrator cannot slip away.
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${input.tenantId}::uuid FOR UPDATE`;

    const m = await tx.membership.findUnique({
      where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
      include: { user: true, roles: { include: { role: true } } },
    });
    if (!m) return { ok: false, error: "not_found" } as const;

    const state = memberState(m.status, m.user.passwordHash);
    if (!CHANGE[input.change].from.includes(state)) {
      return { ok: false, error: "invalid_state" } as const;
    }
    const roleKeys = m.roles.map((r) => r.role.key).sort();
    if (
      input.change !== "reactivate" &&
      m.status === "ACTIVE" &&
      roleKeys.includes(ORG_ADMIN_ROLE) &&
      !(await otherAdminExists(tx, input.tenantId, m.id))
    ) {
      return { ok: false, error: "last_admin" } as const;
    }

    if (input.change === "remove") {
      await tx.membership.delete({ where: { id: m.id } });
    } else {
      await tx.membership.update({
        where: { id: m.id },
        data: { status: input.change === "suspend" ? "SUSPENDED" : "ACTIVE" },
      });
    }
    // Sessions working in this tenant drop back to choosing an organisation; the
    // person's access to their other organisations is untouched.
    const moved =
      input.change === "reactivate"
        ? { count: 0 }
        : await tx.session.updateMany({
            where: { userId: m.userId, tenantId: input.tenantId, revokedAt: null },
            data: { tenantId: null },
          });

    await writeAudit(
      {
        action: CHANGE[input.change].audit,
        tenantId: input.tenantId,
        actorUserId: actor.actorUserId,
        entityType: "Membership",
        entityId: m.id,
        metadata: {
          email: m.user.email,
          reason,
          ...(input.change === "remove" ? { roles: roleKeys } : {}),
          ...(moved.count > 0 ? { sessionsMoved: moved.count } : {}),
        },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    if (input.change === "reactivate") {
      await addNotification(
        {
          tenantId: input.tenantId,
          recipientUserIds: [m.userId],
          actorUserId: actor.actorUserId,
          type: "user.reactivated",
          title: "Your access was restored",
          body: `Your roles apply again: ${roleNames(m.roles.map((r) => r.role))}.`,
          link: "/app",
        },
        tx,
      );
    }
    return { ok: true, user: m.user } as const;
  });

  if (!result.ok) return result;
  if (input.change === "remove") await endAccessIfUnattached(result.user, now);
  return { ok: true };
}

// ─────────────────────────────────────────────────────────────
// Roles
// ─────────────────────────────────────────────────────────────

export type SetRolesResult =
  | { ok: true; changed: boolean }
  | { ok: false; error: "not_found" | "no_roles" | "unknown_role" | "last_admin" };

export async function setMemberRoles(
  input: { tenantId: string; userId: string; roleKeys: string[] },
  actor: Actor,
): Promise<SetRolesResult> {
  const roleKeys = [...new Set(input.roleKeys)].sort();
  if (roleKeys.length === 0) return { ok: false, error: "no_roles" };

  return withTenant(input.tenantId, async (tx) => {
    // Serialise role changes per tenant so two admins cannot remove each other at once.
    await tx.$queryRaw`SELECT id FROM "Tenant" WHERE id = ${input.tenantId}::uuid FOR UPDATE`;

    const m = await tx.membership.findUnique({
      where: { tenantId_userId: { tenantId: input.tenantId, userId: input.userId } },
      include: { roles: { include: { role: true } } },
    });
    if (!m) return { ok: false, error: "not_found" } as const;

    const roles = await tx.role.findMany({
      where: { tenantId: input.tenantId, key: { in: roleKeys } },
    });
    if (roles.length !== roleKeys.length) return { ok: false, error: "unknown_role" } as const;

    const before = m.roles.map((r) => r.role.key).sort();
    if (before.join() === roleKeys.join()) return { ok: true, changed: false } as const;

    const losingAdmin = before.includes(ORG_ADMIN_ROLE) && !roleKeys.includes(ORG_ADMIN_ROLE);
    if (losingAdmin && !(await otherAdminExists(tx, input.tenantId, m.id))) {
      return { ok: false, error: "last_admin" } as const;
    }

    await tx.membershipRole.deleteMany({ where: { membershipId: m.id } });
    await tx.membershipRole.createMany({
      data: roles.map((r) => ({ membershipId: m.id, roleId: r.id })),
    });
    await writeAudit(
      {
        action: "role.assignment_changed",
        tenantId: input.tenantId,
        actorUserId: actor.actorUserId,
        entityType: "Membership",
        entityId: m.id,
        metadata: { before, after: roleKeys },
        ipAddress: actor.ipAddress,
      },
      tx,
    );
    await addNotification(
      {
        tenantId: input.tenantId,
        recipientUserIds: [m.userId],
        actorUserId: actor.actorUserId,
        type: "role.assignment_changed",
        title: "Your roles changed",
        body: `Now: ${roleNames(roles)}. Before: ${roleNames(m.roles.map((r) => r.role))}.`,
        link: "/app",
      },
      tx,
    );
    return { ok: true, changed: true } as const;
  });
}

function roleNames(roles: { name: string }[]): string {
  return roles
    .map((r) => r.name)
    .sort()
    .join(", ");
}

/** Another active member who has set a password holds Organisation Administrator. */
async function otherAdminExists(
  client: Pick<Prisma.TransactionClient, "membership">,
  tenantId: string,
  excludeMembershipId: string,
): Promise<boolean> {
  const count = await client.membership.count({
    where: {
      tenantId,
      id: { not: excludeMembershipId },
      status: "ACTIVE",
      user: { status: "ACTIVE" },
      roles: { some: { role: { key: ORG_ADMIN_ROLE } } },
    },
  });
  return count > 0;
}
