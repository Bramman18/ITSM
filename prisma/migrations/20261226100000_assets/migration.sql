-- CreateEnum
CREATE TYPE "AssetCategory" AS ENUM ('LAPTOP', 'DESKTOP', 'MONITOR', 'PHONE', 'TABLET', 'PRINTER', 'NETWORK', 'SERVER', 'ACCESSORY', 'OTHER');

-- CreateEnum
CREATE TYPE "AssetStatus" AS ENUM ('IN_STOCK', 'IN_USE', 'IN_REPAIR', 'LOST', 'RETIRED');

-- CreateTable
CREATE TABLE "Asset" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "organisationId" UUID NOT NULL,
    "tag" TEXT NOT NULL,
    "category" "AssetCategory" NOT NULL,
    "manufacturer" TEXT,
    "model" TEXT,
    "serialNumber" TEXT,
    "status" "AssetStatus" NOT NULL DEFAULT 'IN_STOCK',
    "departmentId" UUID,
    "locationId" UUID,
    "notes" TEXT,
    "supplier" TEXT,
    "orderNumber" TEXT,
    "purchaseDate" DATE,
    "purchaseCost" DECIMAL(12,2),
    "currency" TEXT,
    "warrantyEnd" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Asset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AssetAssignment" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "assetId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "fromDate" DATE NOT NULL,
    "untilDate" DATE,
    "handedOverById" UUID,
    "takenBackById" UUID,
    "note" TEXT,
    "endNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AssetAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Asset_tenantId_status_idx" ON "Asset"("tenantId", "status");

-- CreateIndex
CREATE INDEX "Asset_departmentId_idx" ON "Asset"("departmentId");

-- CreateIndex
CREATE INDEX "Asset_locationId_idx" ON "Asset"("locationId");

-- CreateIndex
CREATE UNIQUE INDEX "Asset_tenantId_tag_key" ON "Asset"("tenantId", "tag");

-- CreateIndex
CREATE INDEX "AssetAssignment_assetId_idx" ON "AssetAssignment"("assetId");

-- CreateIndex
CREATE INDEX "AssetAssignment_employeeId_idx" ON "AssetAssignment"("employeeId");

-- CreateIndex
CREATE INDEX "AssetAssignment_tenantId_untilDate_idx" ON "AssetAssignment"("tenantId", "untilDate");

-- CreateIndex
CREATE INDEX "AssetAssignment_handedOverById_idx" ON "AssetAssignment"("handedOverById");

-- CreateIndex
CREATE INDEX "AssetAssignment_takenBackById_idx" ON "AssetAssignment"("takenBackById");

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_departmentId_fkey" FOREIGN KEY ("departmentId") REFERENCES "Department"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Asset" ADD CONSTRAINT "Asset_locationId_fkey" FOREIGN KEY ("locationId") REFERENCES "Location"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "Asset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_handedOverById_fkey" FOREIGN KEY ("handedOverById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AssetAssignment" ADD CONSTRAINT "AssetAssignment_takenBackById_fkey" FOREIGN KEY ("takenBackById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- CR-0022: rules the database enforces whatever the application does.
CREATE UNIQUE INDEX "Asset_tag_any_case" ON "Asset"("tenantId", lower("tag"));
CREATE UNIQUE INDEX "Asset_serial_any_case" ON "Asset"("tenantId", lower("serialNumber"));
CREATE UNIQUE INDEX "AssetAssignment_one_holder" ON "AssetAssignment"("assetId") WHERE "untilDate" IS NULL;
ALTER TABLE "Asset"
  ADD CONSTRAINT "Asset_cost_has_currency" CHECK (("purchaseCost" IS NULL) = ("currency" IS NULL)),
  ADD CONSTRAINT "Asset_cost_not_negative" CHECK ("purchaseCost" >= 0),
  ADD CONSTRAINT "Asset_currency_code" CHECK ("currency" ~ '^[A-Z]{3}$');
ALTER TABLE "AssetAssignment"
  ADD CONSTRAINT "AssetAssignment_dates_in_order" CHECK ("untilDate" >= "fromDate");

-- Assets are tenant data (CR-0010).
ALTER TABLE "Asset" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Asset" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Asset"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "AssetAssignment" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AssetAssignment" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AssetAssignment"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

-- Existing tenants receive the feature (ADR-0005); the options about employees only
-- where there are employee records.
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT "id", option FROM "Tenant", (VALUES ('assets'), ('assets.purchases')) AS o(option);
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT "tenantId", option FROM "TenantFeature",
  (VALUES ('assets.assignments'), ('assets.own_equipment')) AS o(option)
WHERE "key" = 'employees';
