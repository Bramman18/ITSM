/**
 * Integration tests for invitations (US-105) and role assignment (US-111).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import {
  completePasswordSetup,
  getTenantAccess,
  issuePasswordSetup,
} from "@/modules/platform/auth/service";
import { createTenant } from "@/modules/platform/tenants/service";
import {
  cancelInvitation,
  getMember,
  inviteUser,
  listMembers,
  resendInvitation,
  setMemberRoles,
} from "@/modules/platform/users/service";
import { purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;
const PASSWORD = "correct horse battery staple";

let tenantId: string;
let otherTenantId: string;
let admin: { actorUserId: string; ipAddress: string | null };

async function activate(userId: string) {
  const token = await issuePasswordSetup(userId);
  const result = await completePasswordSetup({ token, password: PASSWORD, ipAddress: null });
  expect(result.ok).toBe(true);
}

async function userId(name: string) {
  return (await db.user.findUniqueOrThrow({ where: { email: email(name) } })).id;
}

const unusedLinks = (id: string) => db.authToken.count({ where: { userId: id, usedAt: null } });

async function makeTenant(name: string) {
  const platform = await db.user.upsert({
    where: { email: email("platform") },
    update: {},
    create: {
      email: email("platform"),
      displayName: "Platform",
      isPlatformAdmin: true,
      status: "ACTIVE",
    },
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

beforeAll(async () => {
  tenantId = await makeTenant("people");
  otherTenantId = await makeTenant("elsewhere");
  const adminId = await userId("people-admin");
  await activate(adminId);
  admin = { actorUserId: adminId, ipAddress: "203.0.113.30" };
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
  await db.$disconnect();
});

describe("invite a user (US-105)", () => {
  it("adds a new person with the chosen roles and a single set-up link", async () => {
    const result = await inviteUser(
      {
        tenantId,
        email: email("new"),
        displayName: "New Person",
        roleKeys: ["employee", "manager"],
      },
      admin,
    );
    expect(result).toMatchObject({ ok: true, emailDelivered: false });

    const id = await userId("new");
    expect(await unusedLinks(id)).toBe(1);
    const member = await getMember(tenantId, id);
    expect(member?.state).toBe("pending");
    expect(member?.roleKeys.sort()).toEqual(["employee", "manager"]);
    expect(member?.history.map((h) => h.action)).toContain("user.invited");

    const listed = (await listMembers(tenantId)).find((m) => m.userId === id);
    expect(listed?.roles.map((r) => r.name)).toEqual(["Employee", "Manager"]);
  });

  it("adds an existing person from another tenant without touching their account", async () => {
    const id = await userId("elsewhere-admin");
    await activate(id);
    const before = await db.user.findUniqueOrThrow({ where: { id } });

    const result = await inviteUser(
      {
        tenantId,
        email: email("elsewhere-admin").toUpperCase(),
        displayName: "Ignored Name",
        roleKeys: ["auditor"],
      },
      admin,
    );
    expect(result).toMatchObject({ ok: true, userId: id });

    const after = await db.user.findUniqueOrThrow({ where: { id } });
    expect(after.passwordHash).toBe(before.passwordHash);
    expect(after.displayName).toBe(before.displayName);
    expect(await unusedLinks(id)).toBe(0);
    expect((await getMember(tenantId, id))?.state).toBe("active");
    // Still a member of their original tenant.
    expect((await getMember(otherTenantId, id))?.roleKeys).toEqual(["org_admin"]);
  });

  it("rejects existing members, missing roles and roles from other tenants", async () => {
    const base = { tenantId, displayName: "X" };
    expect(
      await inviteUser({ ...base, email: email("new"), roleKeys: ["employee"] }, admin),
    ).toEqual({
      ok: false,
      error: "already_member",
    });
    expect(await inviteUser({ ...base, email: email("x1"), roleKeys: [] }, admin)).toEqual({
      ok: false,
      error: "no_roles",
    });
    expect(
      await inviteUser({ ...base, email: email("x2"), roleKeys: ["superuser"] }, admin),
    ).toEqual({
      ok: false,
      error: "unknown_role",
    });
    expect(await db.user.findUnique({ where: { email: email("x2") } })).toBeNull();
  });

  it("re-sends and cancels only pending invitations", async () => {
    await inviteUser(
      { tenantId, email: email("pending"), displayName: "Pending", roleKeys: ["employee"] },
      admin,
    );
    const id = await userId("pending");

    expect(await resendInvitation({ tenantId, userId: id }, admin)).toEqual({
      ok: true,
      emailDelivered: false,
    });
    expect(await unusedLinks(id)).toBe(1);

    expect(await cancelInvitation({ tenantId, userId: id }, admin)).toEqual({ ok: true });
    expect(await getMember(tenantId, id)).toBeNull();
    expect(await unusedLinks(id)).toBe(0);

    // An active member is not "pending".
    expect(await resendInvitation({ tenantId, userId: admin.actorUserId }, admin)).toEqual({
      ok: false,
    });
    expect(await cancelInvitation({ tenantId, userId: admin.actorUserId }, admin)).toEqual({
      ok: false,
    });
  });

  it("will not cancel the only administrator's invitation", async () => {
    const fresh = await makeTenant("fresh");
    const pendingAdmin = await userId("fresh-admin");
    expect(await cancelInvitation({ tenantId: fresh, userId: pendingAdmin }, admin)).toEqual({
      ok: false,
    });
  });
});

describe("assign roles (US-111)", () => {
  it("changes roles, records before and after, and applies on the next request", async () => {
    await inviteUser(
      { tenantId, email: email("staff"), displayName: "Staff", roleKeys: ["employee"] },
      admin,
    );
    const id = await userId("staff");
    await activate(id);
    expect((await getTenantAccess(id, tenantId)).permissions).not.toContain("asset:manage");

    expect(
      await setMemberRoles({ tenantId, userId: id, roleKeys: ["it_admin", "employee"] }, admin),
    ).toEqual({ ok: true, changed: true });
    expect((await getTenantAccess(id, tenantId)).permissions).toContain("asset:manage");

    const change = (await getMember(tenantId, id))?.history.find(
      (h) => h.action === "role.assignment_changed",
    );
    expect(change?.metadata).toEqual({ before: ["employee"], after: ["employee", "it_admin"] });

    expect(
      await setMemberRoles({ tenantId, userId: id, roleKeys: ["employee", "it_admin"] }, admin),
    ).toEqual({ ok: true, changed: false });
  });

  it("requires at least one known role", async () => {
    const id = await userId("staff");
    expect(await setMemberRoles({ tenantId, userId: id, roleKeys: [] }, admin)).toEqual({
      ok: false,
      error: "no_roles",
    });
    expect(await setMemberRoles({ tenantId, userId: id, roleKeys: ["nope"] }, admin)).toEqual({
      ok: false,
      error: "unknown_role",
    });
    expect(
      await setMemberRoles({ tenantId, userId: randomUUID(), roleKeys: ["employee"] }, admin),
    ).toEqual({ ok: false, error: "not_found" });
  });

  it("protects the last active Organisation Administrator", async () => {
    const self = admin.actorUserId;
    expect(await setMemberRoles({ tenantId, userId: self, roleKeys: ["employee"] }, admin)).toEqual(
      {
        ok: false,
        error: "last_admin",
      },
    );

    // A pending administrator does not count: they cannot sign in yet.
    const pendingAdmin = await inviteUser(
      { tenantId, email: email("admin2"), displayName: "Admin Two", roleKeys: ["org_admin"] },
      admin,
    );
    if (!pendingAdmin.ok) throw new Error("invite failed");
    expect(await setMemberRoles({ tenantId, userId: self, roleKeys: ["employee"] }, admin)).toEqual(
      {
        ok: false,
        error: "last_admin",
      },
    );

    // Once the second administrator is active, the first can step down.
    await activate(pendingAdmin.userId);
    expect(await setMemberRoles({ tenantId, userId: self, roleKeys: ["employee"] }, admin)).toEqual(
      {
        ok: true,
        changed: true,
      },
    );
    expect((await getTenantAccess(self, tenantId)).permissions).not.toContain("role:manage");
  });
});
