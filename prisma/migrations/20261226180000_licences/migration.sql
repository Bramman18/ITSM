-- CreateEnum
CREATE TYPE "LicenceType" AS ENUM ('SUBSCRIPTION', 'PERPETUAL');

-- CreateTable
CREATE TABLE "Licence" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "type" "LicenceType" NOT NULL,
    "seats" INTEGER,
    "startDate" DATE,
    "endDate" DATE,
    "notes" TEXT,
    "supplier" TEXT,
    "orderNumber" TEXT,
    "cost" DECIMAL(12,2),
    "currency" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Licence_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LicenceAssignment" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "licenceId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "givenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "givenById" UUID,
    "removedAt" TIMESTAMP(3),
    "removedById" UUID,

    CONSTRAINT "LicenceAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Licence_tenantId_endDate_idx" ON "Licence"("tenantId", "endDate");

-- CreateIndex
CREATE INDEX "Licence_applicationId_idx" ON "Licence"("applicationId");

-- CreateIndex
CREATE INDEX "LicenceAssignment_licenceId_idx" ON "LicenceAssignment"("licenceId");

-- CreateIndex
CREATE INDEX "LicenceAssignment_employeeId_idx" ON "LicenceAssignment"("employeeId");

-- CreateIndex
CREATE INDEX "LicenceAssignment_tenantId_removedAt_idx" ON "LicenceAssignment"("tenantId", "removedAt");

-- CreateIndex
CREATE INDEX "LicenceAssignment_givenById_idx" ON "LicenceAssignment"("givenById");

-- CreateIndex
CREATE INDEX "LicenceAssignment_removedById_idx" ON "LicenceAssignment"("removedById");

-- AddForeignKey
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Licence" ADD CONSTRAINT "Licence_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceAssignment" ADD CONSTRAINT "LicenceAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceAssignment" ADD CONSTRAINT "LicenceAssignment_licenceId_fkey" FOREIGN KEY ("licenceId") REFERENCES "Licence"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceAssignment" ADD CONSTRAINT "LicenceAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceAssignment" ADD CONSTRAINT "LicenceAssignment_givenById_fkey" FOREIGN KEY ("givenById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LicenceAssignment" ADD CONSTRAINT "LicenceAssignment_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- CR-0024: rules the database enforces whatever the application does.
CREATE UNIQUE INDEX "Licence_name_any_case" ON "Licence"("applicationId", lower("name"));
CREATE UNIQUE INDEX "LicenceAssignment_once_each" ON "LicenceAssignment"("licenceId", "employeeId") WHERE "removedAt" IS NULL;
ALTER TABLE "Licence"
  ADD CONSTRAINT "Licence_seats_positive" CHECK ("seats" > 0),
  ADD CONSTRAINT "Licence_dates_in_order" CHECK ("endDate" >= "startDate"),
  ADD CONSTRAINT "Licence_cost_has_currency" CHECK (("cost" IS NULL) = ("currency" IS NULL)),
  ADD CONSTRAINT "Licence_cost_not_negative" CHECK ("cost" >= 0),
  ADD CONSTRAINT "Licence_currency_code" CHECK ("currency" ~ '^[A-Z]{3}$');

-- Licences are tenant data (CR-0010).
ALTER TABLE "Licence" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Licence" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Licence"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "LicenceAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "LicenceAssignment" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "LicenceAssignment"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

-- Tenants receive the options where they have what those need (ADR-0005).
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT a."tenantId", 'assets.licences' FROM "TenantFeature" a
JOIN "TenantFeature" b ON b."tenantId" = a."tenantId" AND b."key" = 'applications'
WHERE a."key" = 'assets';
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT a."tenantId", 'assets.licence_people' FROM "TenantFeature" a
JOIN "TenantFeature" b ON b."tenantId" = a."tenantId" AND b."key" = 'employees'
WHERE a."key" = 'assets.licences';
