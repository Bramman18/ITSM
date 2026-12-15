-- CR-0010: PostgreSQL Row-Level Security for tenant-owned tables (US-114, ADR-0002 layer 3).
--
-- Every tenant-owned row is visible only when the transaction names its tenant:
--     SELECT set_config('app.tenant_id', '<tenant uuid>', true);
-- System work that must cross tenants (sign-in, platform administration, seed,
-- maintenance) sets  app.bypass_rls = 'on'  instead. With neither set, tenant-owned
-- tables look empty, so a forgotten tenant filter can no longer leak another
-- tenant's data.
--
-- RLS does not apply to superusers or roles with BYPASSRLS, so the application
-- connects as a login role that is a member of "nexora_app" (created below);
-- migrations keep using the owner account. See docs/09-devops-deployment/local-development.md.

-- ─── Context helpers ─────────────────────────────────────────

CREATE FUNCTION nexora_tenant_id() RETURNS uuid
LANGUAGE sql STABLE AS $$
  SELECT nullif(current_setting('app.tenant_id', true), '')::uuid
$$;

CREATE FUNCTION nexora_rls_bypass() RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT coalesce(current_setting('app.bypass_rls', true), '') = 'on'
$$;

-- ─── Tables that carry "tenantId" ────────────────────────────

ALTER TABLE "Organisation" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Organisation" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Organisation"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "Department" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Department" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Department"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "Location" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Location" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Location"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "Membership" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Membership" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Membership"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "Role" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Role" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Role"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

-- ─── Link tables: tenant comes from the rows they join ───────

-- A member may only hold roles of the same tenant as the membership.
ALTER TABLE "MembershipRole" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MembershipRole" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "MembershipRole"
  USING (
    nexora_rls_bypass()
    OR EXISTS (
      SELECT 1 FROM "Membership" m
      WHERE m.id = "membershipId" AND m."tenantId" = nexora_tenant_id()
    )
  )
  WITH CHECK (
    nexora_rls_bypass()
    OR (
      EXISTS (
        SELECT 1 FROM "Membership" m
        WHERE m.id = "membershipId" AND m."tenantId" = nexora_tenant_id()
      )
      AND EXISTS (
        SELECT 1 FROM "Role" r WHERE r.id = "roleId" AND r."tenantId" = nexora_tenant_id()
      )
    )
  );

ALTER TABLE "RolePermission" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "RolePermission" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "RolePermission"
  USING (
    nexora_rls_bypass()
    OR EXISTS (SELECT 1 FROM "Role" r WHERE r.id = "roleId" AND r."tenantId" = nexora_tenant_id())
  )
  WITH CHECK (
    nexora_rls_bypass()
    OR EXISTS (SELECT 1 FROM "Role" r WHERE r.id = "roleId" AND r."tenantId" = nexora_tenant_id())
  );

-- ─── Audit events ────────────────────────────────────────────
-- Reading is limited to the tenant (platform events without a tenant need bypass).
-- Appending is allowed in any context: sign-in and similar flows record events for a
-- tenant before a tenant context exists. Changing and deleting are refused by the
-- append-only trigger (CR-0009); deleting additionally needs bypass here.

ALTER TABLE "AuditEvent" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AuditEvent" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_read ON "AuditEvent" FOR SELECT
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());
CREATE POLICY append ON "AuditEvent" FOR INSERT
  WITH CHECK (true);
CREATE POLICY maintenance_delete ON "AuditEvent" FOR DELETE
  USING (nexora_rls_bypass());

-- ─── Application role ────────────────────────────────────────
-- "nexora_app" holds the application's privileges. It cannot log in; each environment
-- creates its own login role as a member of it (npm run db:app-user). It is neither
-- a superuser nor BYPASSRLS, so the policies above apply to it.

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'nexora_app') THEN
    CREATE ROLE nexora_app NOLOGIN NOSUPERUSER NOBYPASSRLS NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

GRANT USAGE ON SCHEMA public TO nexora_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO nexora_app;
-- The migration history is not the application's business (the table is absent in
-- Prisma's temporary shadow database, hence the check).
DO $$
BEGIN
  IF to_regclass('public._prisma_migrations') IS NOT NULL THEN
    REVOKE ALL ON TABLE "_prisma_migrations" FROM nexora_app;
  END IF;
END
$$;
GRANT EXECUTE ON FUNCTION nexora_tenant_id(), nexora_rls_bypass() TO nexora_app;
-- Tables created by later migrations get the same privileges.
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO nexora_app;
