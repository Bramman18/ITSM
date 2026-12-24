/**
 * Cross-tenant attempts against every module (US-114). An administrator of tenant A
 * tries to read, change and remove tenant B's records by their ids; every attempt
 * must fail as "not found" and leave tenant B untouched.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getTenantAccess, switchTenant } from "@/modules/platform/auth/service";
import { auditFilterOptions, searchAuditEvents } from "@/modules/platform/audit/query";
import {
  createDepartment,
  createLocation,
  deleteDepartment,
  deleteLocation,
  getDepartment,
  getLocation,
  getOrganisationProfile,
  listDepartments,
  listLocations,
  updateDepartment,
  updateLocation,
  updateOrganisationProfile,
} from "@/modules/platform/organisation/service";
import { createTenant } from "@/modules/platform/tenants/service";
import {
  cancelInvitation,
  getMember,
  inviteUser,
  listMembers,
  resendInvitation,
  setMemberRoles,
} from "@/modules/platform/users/service";
import { disconnect, fixtures as db, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

let A: string;
let B: string;
let adminA: { actorUserId: string; ipAddress: string | null };
let adminB: { actorUserId: string; ipAddress: string | null };
/** Tenant B's records that tenant A will go after. */
const b = { adminUserId: "", pendingUserId: "", departmentId: "", locationId: "", orgName: "" };

async function makeTenant(name: string, platformId: string) {
  const result = await createTenant(
    {
      name: `${name} ${RUN}`,
      slug: `${name}-${RUN}`,
      organisationName: `${name} Org ${RUN}`,
      adminName: `${name} Admin`,
      adminEmail: email(`${name}-admin`),
    },
    { actorUserId: platformId, ipAddress: null },
  );
  if (!result.ok) throw new Error("tenant not created");
  const admin = await db.user.findUniqueOrThrow({ where: { email: email(`${name}-admin`) } });
  return { tenantId: result.tenantId, adminId: admin.id };
}

beforeAll(async () => {
  const platform = await db.user.create({
    data: { email: email("platform"), displayName: "Platform", isPlatformAdmin: true },
  });
  const ta = await makeTenant("isoa", platform.id);
  const tb = await makeTenant("isob", platform.id);
  A = ta.tenantId;
  B = tb.tenantId;
  adminA = { actorUserId: ta.adminId, ipAddress: null };
  adminB = { actorUserId: tb.adminId, ipAddress: null };
  b.adminUserId = tb.adminId;

  const dept = await createDepartment(
    B,
    { name: "B Finance", code: null, costCentre: null, parentId: null },
    adminB,
  );
  const loc = await createLocation(
    B,
    {
      name: "B Office",
      addressLine1: null,
      addressLine2: null,
      city: null,
      region: null,
      postalCode: null,
      country: null,
    },
    adminB,
  );
  const invite = await inviteUser(
    { tenantId: B, email: email("b-pending"), displayName: "B Pending", roleKeys: ["employee"] },
    adminB,
  );
  if (!dept.ok || !loc.ok || !invite.ok) throw new Error("tenant B data not created");
  b.departmentId = dept.id;
  b.locationId = loc.id;
  b.pendingUserId = invite.userId;
  b.orgName = (await getOrganisationProfile(B))!.name;
}, 60_000);

afterAll(async () => {
  const tenants = await db.tenant.findMany({ where: { slug: { endsWith: `-${RUN}` } } });
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  await purgeAuditEvents({
    OR: [
      { tenantId: { in: tenants.map((t) => t.id) } },
      { actorUserId: { in: users.map((u) => u.id) } },
      { entityId: { in: users.map((u) => u.id) } },
    ],
  });
  await db.tenant.deleteMany({ where: { id: { in: tenants.map((t) => t.id) } } });
  await db.user.deleteMany({ where: { id: { in: users.map((u) => u.id) } } });
  await disconnect();
});

describe("people (US-114)", () => {
  it("cannot list or read another tenant's members", async () => {
    const ids = (await listMembers(A)).map((m) => m.userId);
    expect(ids).not.toContain(b.adminUserId);
    expect(ids).not.toContain(b.pendingUserId);
    expect(await getMember(A, b.adminUserId)).toBeNull();
    expect(await getMember(A, b.pendingUserId)).toBeNull();
  });

  it("cannot change roles, re-send or cancel invitations in another tenant", async () => {
    expect(
      await setMemberRoles({ tenantId: A, userId: b.adminUserId, roleKeys: ["employee"] }, adminA),
    ).toEqual({ ok: false, error: "not_found" });
    expect((await resendInvitation({ tenantId: A, userId: b.pendingUserId }, adminA)).ok).toBe(
      false,
    );
    expect((await cancelInvitation({ tenantId: A, userId: b.pendingUserId }, adminA)).ok).toBe(
      false,
    );

    const admin = await getMember(B, b.adminUserId);
    expect(admin?.roleKeys).toEqual(["org_admin"]);
    expect((await getMember(B, b.pendingUserId))?.state).toBe("pending");
  });

  it("gives no permissions in a tenant the user does not belong to", async () => {
    expect(await getTenantAccess(adminA.actorUserId, B)).toEqual({
      member: false,
      roles: [],
      permissions: [],
      features: new Set(),
    });
  });

  it("cannot switch a session into another tenant", async () => {
    const session = await db.session.create({
      data: {
        userId: adminA.actorUserId,
        tenantId: A,
        tokenHash: `isolation-${RUN}`,
        expiresAt: new Date(Date.now() + 60_000),
      },
    });
    expect(
      await switchTenant({
        sessionId: session.id,
        userId: adminA.actorUserId,
        tenantId: B,
        ipAddress: null,
      }),
    ).toBe(false);
    expect((await db.session.findUniqueOrThrow({ where: { id: session.id } })).tenantId).toBe(A);
    await db.session.delete({ where: { id: session.id } });
  });
});

describe("organisation (US-114)", () => {
  it("each tenant reads and changes only its own profile", async () => {
    const profileA = await getOrganisationProfile(A);
    expect(profileA?.name).not.toBe(b.orgName);
    await updateOrganisationProfile(
      A,
      {
        name: profileA!.name,
        legalName: "A Legal Ltd",
        industry: null,
        country: null,
        timezone: "Europe/London",
      },
      adminA,
    );
    const profileB = await getOrganisationProfile(B);
    expect(profileB).toMatchObject({ name: b.orgName, legalName: null, timezone: "UTC" });
  });

  it("cannot read, change or remove another tenant's department", async () => {
    expect((await listDepartments(A)).map((d) => d.id)).not.toContain(b.departmentId);
    expect(await getDepartment(A, b.departmentId)).toBeNull();
    const input = { name: "Taken over", code: null, costCentre: null, parentId: null };
    expect(await updateDepartment(A, b.departmentId, input, adminA)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await deleteDepartment(A, b.departmentId, adminA)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(
      await createDepartment(A, { ...input, name: "Child", parentId: b.departmentId }, adminA),
    ).toEqual({ ok: false, error: "parent_not_found" });
    expect((await getDepartment(B, b.departmentId))?.name).toBe("B Finance");
  });

  it("cannot read, change or remove another tenant's location", async () => {
    expect((await listLocations(A)).map((l) => l.id)).not.toContain(b.locationId);
    expect(await getLocation(A, b.locationId)).toBeNull();
    const input = {
      name: "Taken over",
      addressLine1: null,
      addressLine2: null,
      city: null,
      region: null,
      postalCode: null,
      country: null,
    };
    expect(await updateLocation(A, b.locationId, input, adminA)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await deleteLocation(A, b.locationId, adminA)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect((await getLocation(B, b.locationId))?.name).toBe("B Office");
  });
});

describe("audit log (US-114)", () => {
  it("never shows another tenant's events, even when asked for its records", async () => {
    const all = await searchAuditEvents(A, {});
    expect(all.events.length).toBeGreaterThan(0);
    expect(all.events.every((e) => e.entityId !== b.departmentId)).toBe(true);
    expect((await searchAuditEvents(A, { entityId: b.departmentId })).events).toEqual([]);
    expect((await searchAuditEvents(A, { actor: adminB.actorUserId })).events).toEqual([]);

    const options = await auditFilterOptions(A);
    expect(options.actors.map((a) => a.id)).not.toContain(adminB.actorUserId);
  });
});
