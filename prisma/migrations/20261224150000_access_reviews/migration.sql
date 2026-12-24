-- CreateEnum
CREATE TYPE "AccessReviewStatus" AS ENUM ('OPEN', 'CLOSED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "AccessReviewDecision" AS ENUM ('PENDING', 'KEEP', 'REMOVE', 'NOT_CONFIRMED', 'GONE');

-- AlterTable
ALTER TABLE "AccessRequest" ADD COLUMN     "removalReason" TEXT,
ADD COLUMN     "removalRequestedAt" TIMESTAMP(3);

-- CreateTable
CREATE TABLE "AccessReview" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "reviewer" "ApprovalKind" NOT NULL,
    "applicationId" UUID,
    "dueDate" DATE NOT NULL,
    "repeatMonths" INTEGER,
    "status" "AccessReviewStatus" NOT NULL DEFAULT 'OPEN',
    "closedReason" TEXT,
    "startedById" UUID,
    "closedById" UUID,
    "closedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AccessReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AccessReviewItem" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "reviewId" UUID NOT NULL,
    "requestId" UUID NOT NULL,
    "decision" "AccessReviewDecision" NOT NULL DEFAULT 'PENDING',
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),
    "comment" TEXT,
    "byAdministrator" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "AccessReviewItem_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "AccessReview_tenantId_status_createdAt_idx" ON "AccessReview"("tenantId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "AccessReview_applicationId_idx" ON "AccessReview"("applicationId");

-- CreateIndex
CREATE INDEX "AccessReviewItem_requestId_idx" ON "AccessReviewItem"("requestId");

-- CreateIndex
CREATE INDEX "AccessReviewItem_tenantId_idx" ON "AccessReviewItem"("tenantId");

-- CreateIndex
CREATE INDEX "AccessReviewItem_decidedById_idx" ON "AccessReviewItem"("decidedById");

-- CreateIndex
CREATE UNIQUE INDEX "AccessReviewItem_reviewId_requestId_key" ON "AccessReviewItem"("reviewId", "requestId");

-- AddForeignKey
ALTER TABLE "AccessReview" ADD CONSTRAINT "AccessReview_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessReview" ADD CONSTRAINT "AccessReview_applicationId_fkey" FOREIGN KEY ("applicationId") REFERENCES "Application"("id") ON DELETE NO ACTION ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessReview" ADD CONSTRAINT "AccessReview_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessReview" ADD CONSTRAINT "AccessReview_closedById_fkey" FOREIGN KEY ("closedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessReviewItem" ADD CONSTRAINT "AccessReviewItem_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessReviewItem" ADD CONSTRAINT "AccessReviewItem_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "AccessReview"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessReviewItem" ADD CONSTRAINT "AccessReviewItem_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "AccessRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AccessReviewItem" ADD CONSTRAINT "AccessReviewItem_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- CR-0019: rules the database enforces whatever the application does.
ALTER TABLE "AccessRequest"
  -- Only access that was given can be waiting for removal.
  ADD CONSTRAINT "AccessRequest_removal_needs_access"
    CHECK ("removalRequestedAt" IS NULL OR "provisioning" IN ('PROVIDED', 'REMOVED'));
ALTER TABLE "AccessReview"
  ADD CONSTRAINT "AccessReview_ended_has_time"
    CHECK (("status" = 'OPEN') = ("closedAt" IS NULL)),
  ADD CONSTRAINT "AccessReview_repeat_positive"
    CHECK ("repeatMonths" IS NULL OR "repeatMonths" > 0);
ALTER TABLE "AccessReviewItem"
  ADD CONSTRAINT "AccessReviewItem_decided_has_time"
    CHECK (("decision" = 'PENDING') = ("decidedAt" IS NULL));

-- Access reviews are tenant data (CR-0010).
ALTER TABLE "AccessReview" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccessReview" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AccessReview"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "AccessReviewItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "AccessReviewItem" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "AccessReviewItem"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

-- Existing tenants with access requests receive the option (ADR-0005).
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT "tenantId", 'access_requests.reviews' FROM "TenantFeature" WHERE "key" = 'access_requests';
