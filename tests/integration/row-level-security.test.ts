/**
 * PostgreSQL Row-Level Security (CR-0010, US-114 criterion 4). These tests talk to
 * the database directly, below the services, to prove the database itself keeps
 * tenants apart even if application code forgets a tenant filter.
 */
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { db, withTenant } from "@/server/db";
import { writeAudit } from "@/modules/platform/audit/audit";
import { provisionSystemRoles, syncPermissionCatalogue } from "@/modules/platform/rbac/provision";
import { disconnect, fixtures, purgeAuditEvents } from "./helpers";

const RUN = randomUUID().slice(0, 8);
let a: string;
let b: string;
let userId: string;

/** Tables that belong to the user or the platform, not to a tenant. */
const NOT_TENANT_OWNED = ["Session"];

beforeAll(async () => {
  await syncPermissionCatalogue(fixtures);
  const user = await fixtures.user.create({
    data: { email: `rls-${RUN}@test.nexora.invalid`, displayName: "RLS" },
  });
  userId = user.id;
  const ids: string[] = [];
  for (const name of ["a", "b"]) {
    const t = await fixtures.tenant.create({ data: { slug: `rls-${name}-${RUN}`, name } });
    const org = await fixtures.organisation.create({
      data: { tenantId: t.id, name: `Org ${name}` },
    });
    const owned = { tenantId: t.id, organisationId: org.id };
    await fixtures.department.create({ data: { ...owned, name: `Dept ${name}` } });
    await fixtures.location.create({ data: { ...owned, name: `Loc ${name}` } });
    await provisionSystemRoles(fixtures, t.id);
    const role = await fixtures.role.findFirstOrThrow({ where: { tenantId: t.id } });
    await fixtures.membership.create({
      data: { tenantId: t.id, userId, roles: { create: [{ roleId: role.id }] } },
    });
    await fixtures.auditEvent.create({ data: { tenantId: t.id, action: "test.rls" } });
    ids.push(t.id);
  }
  [a, b] = ids;
});

afterAll(async () => {
  await purgeAuditEvents({ OR: [{ tenantId: { in: [a, b] } }, { action: "test.rls" }] });
  await fixtures.tenant.deleteMany({ where: { id: { in: [a, b] } } });
  await fixtures.user.deleteMany({ where: { id: userId } });
  await disconnect();
});

const scoped = { tenantId: { in: [] as string[] } };
function both() {
  scoped.tenantId.in = [a, b];
  return { where: scoped };
}

describe("Row-Level Security", () => {
  it("the application login is subject to it", async () => {
    const [role] = await db.$queryRaw<{ rolsuper: boolean; rolbypassrls: boolean }[]>`
      SELECT rolsuper, rolbypassrls FROM pg_roles WHERE rolname = current_user`;
    expect(role).toEqual({ rolsuper: false, rolbypassrls: false });
  });

  it("protects every table that carries a tenant", async () => {
    const rows = await fixtures.$queryRaw<{ table: string; forced: boolean }[]>`
      SELECT c.table_name AS table, cl.relforcerowsecurity AS forced
      FROM information_schema.columns c
      JOIN pg_class cl ON cl.relname = c.table_name
      JOIN pg_namespace n ON n.oid = cl.relnamespace AND n.nspname = c.table_schema
      WHERE c.table_schema = 'public' AND c.column_name = 'tenantId'`;
    const unprotected = rows
      .filter((r) => !r.forced && !NOT_TENANT_OWNED.includes(r.table))
      .map((r) => r.table);
    expect(unprotected).toEqual([]);
    expect(rows.length).toBeGreaterThanOrEqual(6);
  });

  it("shows no tenant rows without a tenant context", async () => {
    expect(await db.organisation.count(both())).toBe(0);
    expect(await db.department.count(both())).toBe(0);
    expect(await db.location.count(both())).toBe(0);
    expect(await db.membership.count(both())).toBe(0);
    expect(await db.role.count(both())).toBe(0);
    expect(await db.auditEvent.count(both())).toBe(0);
    expect(await db.membershipRole.count({ where: { membership: { userId } } })).toBe(0);
    expect(await db.rolePermission.count({ where: { role: both().where } })).toBe(0);
  });

  it("shows exactly one tenant inside its context, even with no tenant filter", async () => {
    const seen = await withTenant(a, async (tx) => ({
      organisations: await tx.organisation.findMany({ where: { tenantId: { in: [a, b] } } }),
      departments: await tx.department.findMany(both()),
      memberships: await tx.membership.findMany({ where: { userId } }),
      links: await tx.membershipRole.count({ where: { membership: { userId } } }),
      rolePermissions: await tx.rolePermission.count({ where: { role: both().where } }),
      audit: await tx.auditEvent.findMany(both()),
    }));
    expect(seen.organisations.map((o) => o.tenantId)).toEqual([a]);
    expect(seen.departments.map((d) => d.tenantId)).toEqual([a]);
    expect(seen.memberships.map((m) => m.tenantId)).toEqual([a]);
    expect(seen.links).toBe(1);
    expect(seen.rolePermissions).toBeGreaterThan(0);
    const viaOwnRoles = await fixtures.rolePermission.count({ where: { role: { tenantId: a } } });
    expect(seen.rolePermissions).toBe(viaOwnRoles);
    expect(seen.audit.every((e) => e.tenantId === a)).toBe(true);
  });

  it("refuses writes into another tenant", async () => {
    await expect(
      withTenant(a, async (tx) => {
        // Even with tenant B's organisation id in hand, the row cannot be written.
        const orgB = await fixtures.organisation.findFirstOrThrow({ where: { tenantId: b } });
        return tx.department.create({
          data: { tenantId: b, organisationId: orgB.id, name: `Sneak ${RUN}` },
        });
      }),
    ).rejects.toThrow();
    // Updates and deletes of another tenant's rows find nothing to change.
    const changed = await withTenant(a, async (tx) => ({
      updated: await tx.location.updateMany({ where: { tenantId: b }, data: { name: "Hijack" } }),
      deleted: await tx.department.deleteMany({ where: { tenantId: b } }),
    }));
    expect(changed).toEqual({ updated: { count: 0 }, deleted: { count: 0 } });
    // Moving an own row into another tenant is refused.
    await expect(
      withTenant(a, (tx) =>
        tx.location.updateMany({ where: { tenantId: a }, data: { tenantId: b } }),
      ),
    ).rejects.toThrow();
    expect(await fixtures.location.findFirstOrThrow({ where: { tenantId: b } })).toMatchObject({
      name: "Loc b",
    });
    expect(await fixtures.department.count({ where: { tenantId: b } })).toBe(1);
  });

  it("refuses giving a member a role of another tenant", async () => {
    const membershipA = await fixtures.membership.findFirstOrThrow({ where: { tenantId: a } });
    const roleB = await fixtures.role.findFirstOrThrow({
      where: { tenantId: b, NOT: { members: { some: {} } } },
    });
    await expect(
      withTenant(a, (tx) =>
        tx.membershipRole.createMany({
          data: [{ membershipId: membershipA.id, roleId: roleB.id }],
        }),
      ),
    ).rejects.toThrow();
  });

  it("does not leak the tenant context through the connection pool", async () => {
    await withTenant(a, (tx) => tx.organisation.count());
    // Many queries in a row reuse pooled connections that just ran withTenant.
    const counts = await Promise.all(
      Array.from({ length: 10 }, () => db.organisation.count(both())),
    );
    expect(counts.every((c) => c === 0)).toBe(true);
    // A failed transaction does not leave its context behind either.
    await expect(
      withTenant(a, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");
    expect(await db.organisation.count(both())).toBe(0);
  });

  it("lets audit events be written without a context, but read only in their tenant", async () => {
    await writeAudit({ action: "test.rls", tenantId: b, entityId: RUN });
    expect(await db.auditEvent.count({ where: { entityId: RUN } })).toBe(0);
    expect(await withTenant(a, (tx) => tx.auditEvent.count({ where: { entityId: RUN } }))).toBe(0);
    expect(await withTenant(b, (tx) => tx.auditEvent.count({ where: { entityId: RUN } }))).toBe(1);
  });

  it("shows nothing for a context naming an unknown tenant", async () => {
    const seen = await db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.tenant_id', ${randomUUID()}, true)`;
      return tx.organisation.count(both());
    });
    expect(seen).toBe(0);
  });
});
