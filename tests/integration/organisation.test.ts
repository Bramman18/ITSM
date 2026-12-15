/**
 * Integration tests for the organisation profile (US-103), departments and locations (US-104).
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db } from "@/server/db";
import { createTenant } from "@/modules/platform/tenants/service";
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
  type DepartmentInput,
  type LocationInput,
} from "@/modules/platform/organisation/service";
import { purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
const DOMAIN = "test.nexora.invalid";
const email = (name: string) => `${name}-${RUN}@${DOMAIN}`;

let tenantId: string;
let otherTenantId: string;
let actor: { actorUserId: string; ipAddress: string | null };

async function makeTenant(name: string) {
  const result = await createTenant(
    {
      name: `${name} ${RUN}`,
      slug: `${name}-${RUN}`,
      organisationName: `${name} ${RUN}`,
      adminName: `${name} Admin`,
      adminEmail: email(`${name}-admin`),
    },
    actor,
  );
  if (!result.ok) throw new Error("tenant not created");
  return result.tenantId;
}

const dept = (name: string, parentId: string | null = null): DepartmentInput => ({
  name,
  code: null,
  costCentre: null,
  parentId,
});

const loc = (name: string, extra: Partial<LocationInput> = {}): LocationInput => ({
  name,
  addressLine1: null,
  addressLine2: null,
  city: null,
  region: null,
  postalCode: null,
  country: null,
  ...extra,
});

async function newDept(name: string, parentId: string | null = null) {
  const r = await createDepartment(tenantId, dept(name, parentId), actor);
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

beforeAll(async () => {
  const platform = await db.user.create({
    data: {
      email: email("platform"),
      displayName: "Platform",
      isPlatformAdmin: true,
      status: "ACTIVE",
    },
  });
  actor = { actorUserId: platform.id, ipAddress: "203.0.113.40" };
  tenantId = await makeTenant("org");
  otherTenantId = await makeTenant("orgother");
});

afterAll(async () => {
  const tenants = await db.tenant.findMany({ where: { slug: { endsWith: `-${RUN}` } } });
  const users = await db.user.findMany({ where: { email: { endsWith: `-${RUN}@${DOMAIN}` } } });
  const tenantIds = tenants.map((t) => t.id);
  const userIds = users.map((u) => u.id);
  await purgeAuditEvents({
    OR: [{ tenantId: { in: tenantIds } }, { actorUserId: { in: userIds } }],
  });
  await db.tenant.deleteMany({ where: { id: { in: tenantIds } } });
  await db.user.deleteMany({ where: { id: { in: userIds } } });
  await db.$disconnect();
});

describe("organisation profile (US-103)", () => {
  it("saves changes and audits only the changed fields", async () => {
    const before = await getOrganisationProfile(tenantId);
    expect(before?.timezone).toBe("UTC");

    const input = {
      name: `org ${RUN}`,
      legalName: "Org Holdings Ltd",
      industry: "Software",
      country: "IN",
      timezone: "Asia/Kolkata",
    };
    expect(await updateOrganisationProfile(tenantId, input, actor)).toEqual({
      ok: true,
      changed: true,
    });
    const after = await getOrganisationProfile(tenantId);
    expect(after).toMatchObject(input);
    expect(after?.history[0]).toMatchObject({
      action: "organisation.updated",
      metadata: {
        before: { legalName: null, industry: null, country: null, timezone: "UTC" },
        after: {
          legalName: "Org Holdings Ltd",
          industry: "Software",
          country: "IN",
          timezone: "Asia/Kolkata",
        },
      },
    });

    // Saving the same values again records nothing.
    expect(await updateOrganisationProfile(tenantId, input, actor)).toEqual({
      ok: true,
      changed: false,
    });
    expect((await getOrganisationProfile(tenantId))?.history).toHaveLength(1);
  });

  it("writes only the profile fields, whatever else the caller passes", async () => {
    const profile = await getOrganisationProfile(tenantId);
    const sneaky = {
      name: profile!.name,
      legalName: profile!.legalName,
      industry: "Hijack attempt",
      country: profile!.country,
      timezone: profile!.timezone,
      tenantId: otherTenantId,
      status: "INACTIVE",
    } as unknown as Parameters<typeof updateOrganisationProfile>[1];
    expect(await updateOrganisationProfile(tenantId, sneaky, actor)).toEqual({
      ok: true,
      changed: true,
    });
    const org = await db.organisation.findFirstOrThrow({ where: { id: profile!.id } });
    expect(org).toMatchObject({ tenantId, status: "ACTIVE", industry: "Hijack attempt" });
    const [latest] = (await getOrganisationProfile(tenantId))!.history;
    expect(latest.metadata).toEqual({
      before: { industry: "Software" },
      after: { industry: "Hijack attempt" },
    });
  });

  it("rejects an unknown country or time zone", async () => {
    const base = { name: `org ${RUN}`, legalName: null, industry: null, timezone: "UTC" };
    expect(await updateOrganisationProfile(tenantId, { ...base, country: "XX" }, actor)).toEqual({
      ok: false,
      error: "invalid_country",
    });
    expect(
      await updateOrganisationProfile(
        tenantId,
        { ...base, country: null, timezone: "Mars/Olympus" },
        actor,
      ),
    ).toEqual({ ok: false, error: "invalid_timezone" });
  });
});

describe("departments (US-104)", () => {
  it("creates nested departments and lists them in tree order", async () => {
    const ops = await newDept("Operations");
    const itDept = await newDept("IT", ops);
    await newDept("Service Desk", itDept);
    await newDept("Finance");

    const list = await listDepartments(tenantId);
    expect(list.map((d) => `${d.depth}:${d.name}`)).toEqual([
      "0:Finance",
      "0:Operations",
      "1:IT",
      "2:Service Desk",
    ]);
    expect(list.find((d) => d.name === "Operations")?.childCount).toBe(1);
    expect(await listDepartments(otherTenantId)).toEqual([]);
  });

  it("keeps names unique per organisation, ignoring case", async () => {
    expect(await createDepartment(tenantId, dept("finance"), actor)).toEqual({
      ok: false,
      error: "name_taken",
    });
    // The same name is fine in another tenant.
    const other = await createDepartment(otherTenantId, dept("Finance"), actor);
    expect(other.ok).toBe(true);
  });

  it("refuses a parent from another tenant", async () => {
    const [foreign] = await listDepartments(otherTenantId);
    expect(await createDepartment(tenantId, dept("Legal", foreign.id), actor)).toEqual({
      ok: false,
      error: "parent_not_found",
    });
  });

  it("stops a department becoming its own ancestor", async () => {
    const list = await listDepartments(tenantId);
    const id = (name: string) => list.find((d) => d.name === name)!.id;

    expect(
      await updateDepartment(
        tenantId,
        id("Operations"),
        dept("Operations", id("Operations")),
        actor,
      ),
    ).toEqual({ ok: false, error: "cycle" });
    expect(
      await updateDepartment(
        tenantId,
        id("Operations"),
        dept("Operations", id("Service Desk")),
        actor,
      ),
    ).toEqual({ ok: false, error: "cycle" });

    // Moving IT under Finance is allowed and audited with before and after.
    expect(
      await updateDepartment(
        tenantId,
        id("IT"),
        { ...dept("IT", id("Finance")), code: "IT" },
        actor,
      ),
    ).toEqual({ ok: true, changed: true });
    const moved = await getDepartment(tenantId, id("IT"));
    expect(moved?.parent?.name).toBe("Finance");
    expect(moved?.history[0]).toMatchObject({
      action: "department.updated",
      metadata: {
        before: { code: null, parentId: id("Operations") },
        after: { code: "IT", parentId: id("Finance") },
      },
    });
  });

  it("blocks removing a department that has sub-departments", async () => {
    const list = await listDepartments(tenantId);
    const id = (name: string) => list.find((d) => d.name === name)!.id;

    expect(await deleteDepartment(tenantId, id("IT"), actor)).toEqual({
      ok: false,
      error: "has_children",
    });
    expect(await deleteDepartment(tenantId, id("Service Desk"), actor)).toEqual({ ok: true });
    expect(await getDepartment(tenantId, id("Service Desk"))).toBeNull();
    const audit = await db.auditEvent.findFirst({
      where: { action: "department.deleted", entityId: id("Service Desk") },
    });
    expect(audit?.metadata).toMatchObject({ before: { name: "Service Desk" } });
  });

  it("cannot read or change another tenant's department", async () => {
    const [foreign] = await listDepartments(otherTenantId);
    expect(await getDepartment(tenantId, foreign.id)).toBeNull();
    expect(await updateDepartment(tenantId, foreign.id, dept("Hijack"), actor)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await deleteDepartment(tenantId, foreign.id, actor)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("locations (US-104)", () => {
  it("creates, renames and removes a location with an audit trail", async () => {
    const created = await createLocation(
      tenantId,
      loc("Chennai HQ", { city: "Chennai", country: "IN" }),
      actor,
    );
    if (!created.ok) throw new Error(created.error);

    expect(await createLocation(tenantId, loc("chennai hq"), actor)).toEqual({
      ok: false,
      error: "name_taken",
    });
    expect(await createLocation(tenantId, loc("Nowhere", { country: "XX" }), actor)).toEqual({
      ok: false,
      error: "invalid_country",
    });

    expect(
      await updateLocation(
        tenantId,
        created.id,
        loc("Chennai Head Office", { city: "Chennai", country: "IN" }),
        actor,
      ),
    ).toEqual({ ok: true, changed: true });
    const l = await getLocation(tenantId, created.id);
    expect(l?.history.map((h) => h.action)).toEqual(["location.updated", "location.created"]);
    expect(l?.history[0].metadata).toEqual({
      before: { name: "Chennai HQ" },
      after: { name: "Chennai Head Office" },
    });
    expect((await listLocations(tenantId)).map((x) => x.name)).toEqual(["Chennai Head Office"]);
    expect(await getLocation(otherTenantId, created.id)).toBeNull();

    expect(await deleteLocation(otherTenantId, created.id, actor)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await deleteLocation(tenantId, created.id, actor)).toEqual({ ok: true });
    expect(await listLocations(tenantId)).toEqual([]);
  });
});
