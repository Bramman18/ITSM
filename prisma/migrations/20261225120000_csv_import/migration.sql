-- CR-0020: access from before Nexora, recorded without a request or approval.
ALTER TABLE "AccessRequest" ADD COLUMN "preexisting" BOOLEAN NOT NULL DEFAULT false;
-- It is always access somebody has, or had: never a request.
ALTER TABLE "AccessRequest" ADD CONSTRAINT "AccessRequest_preexisting_is_access"
  CHECK (NOT "preexisting" OR "provisioning" IN ('PROVIDED', 'REMOVED'));

-- Existing tenants receive the new options with the features they belong to (ADR-0005).
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT "tenantId", "key" || '.import' FROM "TenantFeature"
WHERE "key" IN ('employees', 'access_requests');
