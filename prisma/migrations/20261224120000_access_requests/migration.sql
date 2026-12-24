-- CreateEnum
CREATE TYPE "AccessRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AccessProvisioning" AS ENUM ('NONE', 'TO_DO', 'PROVIDED', 'REMOVED');

-- CreateEnum
CREATE TYPE "ApprovalKind" AS ENUM ('MANAGER', 'OWNER', 'ADMIN');

-- CreateEnum
CREATE TYPE "ApprovalStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- AlterTable
ALTER TABLE "Application" ADD COLUMN     "managerApproval" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "ownerApproval" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "requestable" BOOLEAN NOT NULL DEFAULT true;

-- AlterTable
ALTER TABLE "Employee" ADD COLUMN     "membershipId" UUID;

-- CreateTable
CREATE TABLE "AccessRequest" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "applicationId" UUID NOT NULL,
    "requestedById" UUID,
    "reason" TEXT NOT NULL,
    "status" "AccessRequestStatus" NOT NULL DEFAULT 'PENDING',
    "currentKind" "ApprovalKind",
    "provisioning" "AccessProvisioning" NOT NULL DEFAULT 'NONE',
    "closedReason" TEXT,
    "providedAt" TIMESTAMP(3),
    "providedById" UUID,
    "providedNote" TEXT,
    "removedAt" TIMESTAMP(3),
    "removedById" UUID,
    "removedReason" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AccessRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessApproval" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "kind" "ApprovalKind" NOT NULL,
    "position" INTEGER NOT NULL,
    "status" "ApprovalStatus" NOT NULL DEFAULT 'PENDING',
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "comment" TEXT,
    "byAdministrator" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AccessApproval_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccessRequest_tenantId_status_provisioning_createdAt_idx" ON "AccessRequest"("tenantId", "status", "provisioning", "createdAt");

-- CreateIndex
CREATE INDEX "AccessRequest_employeeId_idx" ON "AccessRequest"("employeeId");

-- CreateIndex
CREATE INDEX "AccessRequest_applicationId_idx" ON "AccessRequest"("applicationId");

-- CreateIndex
CREATE INDEX "AccessApproval_tenantId_idx" ON "AccessApproval"("tenantId");

-- CreateIndex
CREATE INDEX "AccessApproval_decidedById_idx" ON "AccessApproval"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "AccessApproval_requestId_kind_key" ON "AccessApproval"("requestId", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "Employee_membershipId_key" ON "Employee"("membershipId");

-- AddForeignKey
ALTER TABLE "Employee" ADD CONSTRAINT "Employee_membershipId_fkey" FOREIGN KEY ("membershipId") REFERENCES "Membership"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_providedById_fkey" FOREIGN KEY ("providedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_removedById_fkey" FOREIGN KEY ("removedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessApproval" ADD CONSTRAINT "AccessApproval_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessApproval" ADD CONSTRAINT "AccessApproval_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AccessRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessApproval" ADD CONSTRAINT "AccessApproval_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- CR-0018: rules the database enforces whatever the application does.
-- One open request, or access, per employee and application.
CREATE UNIQUE INDEX "AccessRequest_one_open"
  ON "AccessRequest" ("employeeId", "applicationId")
  WHERE "status" = 'PENDING' OR "provisioning" IN ('TO_DO', 'PROVIDED');

ALTER TABLE "AccessRequest"
  -- Somebody's turn exactly while the request is pending.
  ADD CONSTRAINT "AccessRequest_turn_while_pending"
    CHECK (("status" = 'PENDING') = ("currentKind" IS NOT NULL)),
  -- Access can only be given after approval.
  ADD CONSTRAINT "AccessRequest_provisioning_needs_approval"
    CHECK (("status" = 'APPROVED') = ("provisioning" <> 'NONE'));

ALTER TABLE "AccessApproval"
  ADD CONSTRAINT "AccessApproval_decided_has_time"
    CHECK (("status" = 'PENDING') = ("decidedAt" IS NULL));

-- Access requests are tenant data (CR-0010).
ALTER TABLE "AccessRequest" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccessRequest" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AccessRequest"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "AccessApproval" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccessApproval" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AccessApproval"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

-- Existing tenants that already have what this feature needs receive it (ADR-0005).
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT e."tenantId", 'access_requests'
FROM "TenantFeature" e
JOIN "TenantFeature" a ON a."tenantId" = e."tenantId" AND a."key" = 'applications'
WHERE e."key" = 'employees';
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT r."tenantId", o."option"
FROM "TenantFeature" r
CROSS JOIN (VALUES
  ('access_requests.manager_approval', 'employees.reporting_lines'),
  ('access_requests.owner_approval', 'applications.owners')
) AS o("option", "needs")
JOIN "TenantFeature" n ON n."tenantId" = r."tenantId" AND n."key" = o."needs"
WHERE r."key" = 'access_requests';
