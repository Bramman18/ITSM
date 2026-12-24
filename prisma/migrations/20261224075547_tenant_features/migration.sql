-- CreateTable
CREATE TABLE "TenantFeature" (
    "tenantId" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TenantFeature_pkey" PRIMARY KEY ("tenantId","key")
);

-- AddForeignKey
ALTER TABLE "TenantFeature" ADD CONSTRAINT "TenantFeature_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CR-0017: existing tenants keep everything they have today.
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT t."id", k."key"
FROM "Tenant" t
CROSS JOIN (VALUES
  ('employees'), ('employees.reporting_lines'), ('applications'), ('applications.owners')
) AS k("key");

-- A tenant can see its own features but never change them: every write needs the system
-- view, which only platform administration uses.
ALTER TABLE "TenantFeature" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "TenantFeature" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "TenantFeature"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass());
CREATE POLICY platform_only_delete ON "TenantFeature" AS RESTRICTIVE FOR DELETE
  USING (nexora_rls_bypass());
