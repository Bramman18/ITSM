/**
 * Suspend, reactivate and remove members (US-121).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  completePasswordSetup,
  getTenantAccess,
  issuePasswordSetup,
  listAvailableTenants,
} from "@/modules/platform/auth/service";
import { createTenant } from "@/modules/platform/tenants/service";
import {
  changeMember,
  getMember,
  inviteUser,
  listMembers,
  setMemberRoles,
} from "@/modules/platform/users/service";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const REASON = "Left the company";

let tenantId: string;
let otherTenantId: string;
let admin: { actorUserId: string; ipAddress: string | null };

async function makeTenant(name: string) {
  const platform = await db.user.upsert({
    where: { email: email("platform") },
    update: {},
    create: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  const result = await createTenant(
    {
      name: `${name} ${RUN}`,
      slug: `${name}-${RUN}`,
      organisationName: `${name} ${RUN}`,
      adminName: `${name} Admin`,
      adminEmail: email(`${name}-admin`),
    },
    { actorUserId: platform.id, ipAddress: null },
  );
  if (!result.ok) throw new Error("tenant not created");
  return result.tenantId;
}

async function activate(userId: string) {
  const token = await issuePasswordSetup(userId);
  const result = await completePasswordSetup({
    token,
    password: "correct horse battery staple",
    ipAddress: null,
  });
  expect(result.ok).toBe(true);
}

/** A member with a password, holding `roles` in `tenant`. */
async function member(name: string, roles: string[], tenant = tenantId) {
  const result = await inviteUser(
    { tenantId: tenant, email: email(name), displayName: name, roleKeys: roles },
    admin,
  );
  if (!result.ok) throw new Error(result.error);
  await activate(result.userId);
  return result.userId;
}

/** An open session working in `tenant`. */
function session(userId: string, tenant: string | null) {
  return db.session.create({
    data: {
      userId,
      tenantId: tenant,
      tokenHash: randomUUID(),
      expiresAt: new Date(Date.now() + 3_600_000),
    },
  });
}

const change = (userId: string, c: "suspend" | "reactivate" | "remove", actor = admin) =>
  changeMember({ tenantId, userId, change: c, reason: REASON }, actor);

beforeAll(async () => {
  tenantId = await makeTenant("status");
  otherTenantId = await makeTenant("status-other");
  const adminId = (await db.user.findUniqueOrThrow({ where: { email: email("status-admin") } })).id;
  await activate(adminId);
  admin = { actorUserId: adminId, ipAddress: "203.0.113.40" };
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
  await db.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await disconnect();
});

describe("suspend and reactivate (US-121)", () => {
  it("stops access to this organisation only, keeps roles, and audits the reason", async () => {
    const id = await member("sam", ["employee", "manager"]);
    // Sam also works in another organisation.
    const otherAdmin = await db.user.findUniqueOrThrow({
      where: { email: email("status-other-admin") },
    });
    await inviteUser(
      { tenantId: otherTenantId, email: email("sam"), displayName: "Sam", roleKeys: ["employee"] },
      { actorUserId: otherAdmin.id, ipAddress: null },
    );
    const here = await session(id, tenantId);
    const there = await session(id, otherTenantId);

    expect(await change(id, "suspend")).toEqual({ ok: true });

    expect((await getTenantAccess(id, tenantId)).member).toBe(false);
    expect((await getTenantAccess(id, otherTenantId)).member).toBe(true);
    expect((await listAvailableTenants(id)).map((t) => t.id)).toEqual([otherTenantId]);
    // The session working here drops back to choosing an organisation; the other is untouched.
    expect(await db.session.findUniqueOrThrow({ where: { id: here.id } })).toMatchObject({
      tenantId: null,
      revokedAt: null,
    });
    expect(await db.session.findUniqueOrThrow({ where: { id: there.id } })).toMatchObject({
      tenantId: otherTenantId,
      revokedAt: null,
    });

    const m = await getMember(tenantId, id);
    expect(m?.state).toBe("suspended");
    expect(m?.roleKeys.sort()).toEqual(["employee", "manager"]);
    expect(m?.history[0]).toMatchObject({
      action: "user.suspended",
      actorEmail: email("status-admin"),
      metadata: { email: email("sam"), reason: REASON, sessionsMoved: 1 },
    });
    expect((await listMembers(tenantId)).find((x) => x.userId === id)?.state).toBe("suspended");

    // Only the allowed transitions.
    expect(await change(id, "suspend")).toEqual({ ok: false, error: "invalid_state" });
    expect(await change(id, "reactivate")).toEqual({ ok: true });
    expect(await change(id, "reactivate")).toEqual({ ok: false, error: "invalid_state" });

    const access = await getTenantAccess(id, tenantId);
    expect(access.member).toBe(true);
    expect(access.roles.length).toBe(2);
    expect((await getMember(tenantId, id))?.history[0]).toMatchObject({
      action: "user.reactivated",
      metadata: { reason: REASON },
    });
  });

  it("refuses pending invitations, yourself and unknown people", async () => {
    const pending = await inviteUser(
      { tenantId, email: email("pending"), displayName: "Pending", roleKeys: ["employee"] },
      admin,
    );
    if (!pending.ok) throw new Error(pending.error);
    expect(await change(pending.userId, "suspend")).toEqual({ ok: false, error: "invalid_state" });
    expect(await change(pending.userId, "remove")).toEqual({ ok: false, error: "invalid_state" });
    expect(await change(admin.actorUserId, "suspend")).toEqual({ ok: false, error: "self" });
    expect(await change(admin.actorUserId, "remove")).toEqual({ ok: false, error: "self" });
    expect(await change(randomUUID(), "suspend")).toEqual({ ok: false, error: "not_found" });
  });

  it("never leaves the organisation without an active administrator", async () => {
    const second = await member("second-admin", ["org_admin"]);
    const helper = { actorUserId: second, ipAddress: null };
    // Two administrators: one may be suspended...
    expect(await change(admin.actorUserId, "suspend", helper)).toEqual({ ok: true });
    // ...but not the last active one, by suspension or removal.
    const third = await member("third", ["employee"]);
    expect(await change(second, "suspend", { actorUserId: third, ipAddress: null })).toEqual({
      ok: false,
      error: "last_admin",
    });
    expect(await change(second, "remove", { actorUserId: third, ipAddress: null })).toEqual({
      ok: false,
      error: "last_admin",
    });
    // And role changes respect suspension: the suspended admin does not count.
    expect(
      await setMemberRoles({ tenantId, userId: second, roleKeys: ["employee"] }, helper),
    ).toEqual({ ok: false, error: "last_admin" });
    expect(await change(admin.actorUserId, "reactivate", helper)).toEqual({ ok: true });
  });
});

describe("remove (US-121)", () => {
  it("deletes the membership, keeps the account and history, and ends access if unattached", async () => {
    const id = await member("rita", ["auditor"]);
    const open = await session(id, tenantId);
    const membershipId = (
      await db.membership.findUniqueOrThrow({
        where: { tenantId_userId: { tenantId, userId: id } },
      })
    ).id;
    await issuePasswordSetup(id); // an unused link that must stop working

    expect(await change(id, "remove")).toEqual({ ok: true });

    expect(await getMember(tenantId, id)).toBeNull();
    expect(await db.user.count({ where: { id } })).toBe(1);
    expect(await db.membershipRole.count({ where: { membershipId } })).toBe(0);
    expect(
      (await db.session.findUniqueOrThrow({ where: { id: open.id } })).revokedAt,
    ).not.toBeNull();
    expect(await db.authToken.count({ where: { userId: id, usedAt: null } })).toBe(0);
    const audit = await db.auditEvent.findFirstOrThrow({
      where: { action: "user.removed", entityId: membershipId },
    });
    expect(audit).toMatchObject({
      tenantId,
      actorUserId: admin.actorUserId,
      metadata: { email: email("rita"), reason: REASON, roles: ["auditor"] },
    });
    expect(await change(id, "remove")).toEqual({ ok: false, error: "not_found" });
  });

  it("keeps sessions of people who still belong elsewhere, and removes suspended members", async () => {
    const id = await member("omar", ["employee"]);
    const otherAdmin = await db.user.findUniqueOrThrow({
      where: { email: email("status-other-admin") },
    });
    await inviteUser(
      {
        tenantId: otherTenantId,
        email: email("omar"),
        displayName: "Omar",
        roleKeys: ["employee"],
      },
      { actorUserId: otherAdmin.id, ipAddress: null },
    );
    const open = await session(id, tenantId);
    expect(await change(id, "suspend")).toEqual({ ok: true });
    expect(await change(id, "remove")).toEqual({ ok: true });
    expect(await db.session.findUniqueOrThrow({ where: { id: open.id } })).toMatchObject({
      revokedAt: null,
      tenantId: null,
    });
    expect((await getTenantAccess(id, otherTenantId)).member).toBe(true);
  });

  it("cannot reach members of another organisation", async () => {
    const otherAdmin = await db.user.findUniqueOrThrow({
      where: { email: email("status-other-admin") },
    });
    expect(
      await changeMember(
        { tenantId, userId: otherAdmin.id, change: "suspend", reason: REASON },
        admin,
      ),
    ).toEqual({ ok: false, error: "not_found" });
    const theirs = await db.membership.findFirstOrThrow({ where: { userId: otherAdmin.id } });
    expect(theirs.status).toBe("ACTIVE");
  });
});
