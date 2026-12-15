-- CR-0009: audit events are append-only (US-114, US-115).
--
-- The application only ever inserts audit events. This makes the database refuse
-- every UPDATE, DELETE and TRUNCATE as well, so a bug or a compromised application
-- account cannot quietly rewrite history.
--
-- Two exceptions:
-- 1. Deleting a tenant or user sets the matching "tenantId" / "actorUserId" to NULL
--    (ON DELETE SET NULL). That UPDATE changes nothing else and is allowed, so the
--    event itself is kept.
-- 2. Maintenance (retention clean-up, test clean-up) may delete rows inside a
--    transaction that first runs:  SELECT set_config('nexora.audit_maintenance', 'on', true);
--    The setting lasts only until that transaction ends.

CREATE FUNCTION audit_event_append_only() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF current_setting('nexora.audit_maintenance', true) = 'on' THEN
    IF TG_OP = 'DELETE' THEN
      RETURN OLD;
    END IF;
    RETURN NEW;
  END IF;

  IF TG_OP = 'UPDATE'
     AND NEW.id = OLD.id
     AND NEW.action = OLD.action
     AND NEW."entityType" IS NOT DISTINCT FROM OLD."entityType"
     AND NEW."entityId" IS NOT DISTINCT FROM OLD."entityId"
     AND NEW.metadata IS NOT DISTINCT FROM OLD.metadata
     AND NEW."ipAddress" IS NOT DISTINCT FROM OLD."ipAddress"
     AND NEW."createdAt" = OLD."createdAt"
     AND (NEW."tenantId" IS NOT DISTINCT FROM OLD."tenantId" OR NEW."tenantId" IS NULL)
     AND (NEW."actorUserId" IS NOT DISTINCT FROM OLD."actorUserId" OR NEW."actorUserId" IS NULL)
  THEN
    -- A referenced tenant or user was deleted (ON DELETE SET NULL).
    RETURN NEW;
  END IF;

  RAISE EXCEPTION 'audit events are append-only (% refused)', TG_OP
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER audit_event_append_only
  BEFORE UPDATE OR DELETE ON "AuditEvent"
  FOR EACH ROW EXECUTE FUNCTION audit_event_append_only();

CREATE TRIGGER audit_event_no_truncate
  BEFORE TRUNCATE ON "AuditEvent"
  FOR EACH STATEMENT EXECUTE FUNCTION audit_event_append_only();
