-- CreateEnum
CREATE TYPE "ApplicationCategory" AS ENUM ('PRODUCTIVITY', 'BUSINESS', 'FINANCE_HR', 'DEVELOPMENT', 'INFRASTRUCTURE', 'SECURITY', 'OTHER');

-- CreateEnum
CREATE TYPE "ApplicationCriticality" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL');

-- CreateEnum
CREATE TYPE "ApplicationStatus" AS ENUM ('ACTIVE', 'RETIRED');

-- CreateTable
CREATE TABLE "Application" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "category" "ApplicationCategory" NOT NULL DEFAULT 'OTHER',
    "vendor" TEXT,
    "url" TEXT,
    "criticality" "ApplicationCriticality" NOT NULL DEFAULT 'MEDIUM',
    "status" "ApplicationStatus" NOT NULL DEFAULT 'ACTIVE',
    "ownerId" UUID,
    "backupOwnerId" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Application_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Application_ownerId_idx" ON "Application"("ownerId");

-- CreateIndex
CREATE INDEX "Application_backupOwnerId_idx" ON "Application"("backupOwnerId");

-- CreateIndex
CREATE UNIQUE INDEX "Application_tenantId_name_key" ON "Application"("tenantId", "name");

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Application" ADD CONSTRAINT "Application_backupOwnerId_fkey" FOREIGN KEY ("backupOwnerId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- CR-0016: rules the database enforces whatever the application does.
ALTER TABLE "Application"
  ADD CONSTRAINT "Application_backup_needs_owner"
    CHECK ("backupOwnerId" IS NULL OR ("ownerId" IS NOT NULL AND "backupOwnerId" <> "ownerId")),
  ADD CONSTRAINT "Application_url_is_web_address"
    CHECK ("url" IS NULL OR "url" ~* '^https?://');

-- Applications are tenant data (CR-0010).
ALTER TABLE "Application" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Application" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Application"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());
