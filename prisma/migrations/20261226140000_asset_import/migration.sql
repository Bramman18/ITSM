-- CR-0023: tenants with IT assets receive the new option (ADR-0005).
INSERT INTO "TenantFeature" ("tenantId", "key")
SELECT "tenantId", 'assets.import' FROM "TenantFeature" WHERE "key" = 'assets';
