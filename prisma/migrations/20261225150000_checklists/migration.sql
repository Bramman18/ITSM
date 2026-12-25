-- CreateEnum
CREATE TYPE "ChecklistKind" AS ENUM ('JOIN', 'MOVE', 'LEAVE');

-- CreateEnum
CREATE TYPE "ChecklistStatus" AS ENUM ('OPEN', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "ChecklistTeam" AS ENUM ('MANAGER', 'HR', 'IT', 'ACCESS');

-- CreateEnum
CREATE TYPE "ChecklistTaskState" AS ENUM ('OPEN', 'DONE', 'NOT_NEEDED');

-- CreateTable
CREATE TABLE "ChecklistTemplate" (
    "tenantId" UUID NOT NULL,
    "kind" "ChecklistKind" NOT NULL,
    "tasks" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ChecklistTemplate_pkey" PRIMARY KEY ("tenantId","kind")
);

-- CreateTable
CREATE TABLE "Checklist" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "employeeId" UUID NOT NULL,
    "kind" "ChecklistKind" NOT NULL,
    "date" DATE NOT NULL,
    "status" "ChecklistStatus" NOT NULL DEFAULT 'OPEN',
    "closedReason" TEXT,
    "closedAt" TIMESTAMP(3),
    "startedById" UUID,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Checklist_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChecklistTask" (
    "id" UUID NOT NULL,
    "tenantId" UUID NOT NULL,
    "checklistId" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "details" TEXT,
    "team" "ChecklistTeam" NOT NULL,
    "dueDate" DATE NOT NULL,
    "state" "ChecklistTaskState" NOT NULL DEFAULT 'OPEN',
    "comment" TEXT,
    "decidedById" UUID,
    "decidedAt" TIMESTAMP(3),

    CONSTRAINT "ChecklistTask_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "Checklist_tenantId_status_date_idx" ON "Checklist"("tenantId", "status", "date");

-- CreateIndex
CREATE INDEX "Checklist_employeeId_idx" ON "Checklist"("employeeId");

-- CreateIndex
CREATE INDEX "ChecklistTask_checklistId_idx" ON "ChecklistTask"("checklistId");

-- CreateIndex
CREATE INDEX "ChecklistTask_tenantId_state_idx" ON "ChecklistTask"("tenantId", "state");

-- CreateIndex
CREATE INDEX "ChecklistTask_decidedById_idx" ON "ChecklistTask"("decidedById");

-- AddForeignKey
ALTER TABLE "ChecklistTemplate" ADD CONSTRAINT "ChecklistTemplate_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checklist" ADD CONSTRAINT "Checklist_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checklist" ADD CONSTRAINT "Checklist_employeeId_fkey" FOREIGN KEY ("employeeId") REFERENCES "Employee"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Checklist" ADD CONSTRAINT "Checklist_startedById_fkey" FOREIGN KEY ("startedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistTask" ADD CONSTRAINT "ChecklistTask_tenantId_fkey" FOREIGN KEY ("tenantId") REFERENCES "Tenant"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistTask" ADD CONSTRAINT "ChecklistTask_checklistId_fkey" FOREIGN KEY ("checklistId") REFERENCES "Checklist"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ChecklistTask" ADD CONSTRAINT "ChecklistTask_decidedById_fkey" FOREIGN KEY ("decidedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- CR-0021: rules the database enforces whatever the application does.
CREATE UNIQUE INDEX "Checklist_one_open_per_kind" ON "Checklist"("employeeId", "kind") WHERE "status" = 'OPEN';
ALTER TABLE "Checklist"
  ADD CONSTRAINT "Checklist_ended_has_time" CHECK (("status" = 'OPEN') = ("closedAt" IS NULL)),
  ADD CONSTRAINT "Checklist_cancelled_has_reason"
    CHECK (("status" = 'CANCELLED') = ("closedReason" IS NOT NULL));
ALTER TABLE "ChecklistTask"
  ADD CONSTRAINT "ChecklistTask_decided_has_time" CHECK (("state" = 'OPEN') = ("decidedAt" IS NULL)),
  ADD CONSTRAINT "ChecklistTask_not_needed_has_reason"
    CHECK ("state" <> 'NOT_NEEDED' OR "comment" IS NOT NULL);

-- Checklists are tenant data (CR-0010).
ALTER TABLE "ChecklistTemplate" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChecklistTemplate" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ChecklistTemplate"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "Checklist" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "Checklist" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "Checklist"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

ALTER TABLE "ChecklistTask" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "ChecklistTask" FORCE ROW LEVEL SECURITY;
CREATE POLICY tenant_isolation ON "ChecklistTask"
  USING (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id())
  WITH CHECK (nexora_rls_bypass() OR "tenantId" = nexora_tenant_id());

-- Existing tenants with employee records receive the options (ADR-0005).
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT "tenantId", option FROM "TenantFeature",
  (VALUES ('employees.checklists'), ('employees.own_checklists')) AS o(option)
WHERE "key" = 'employees';
