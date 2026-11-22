-- Custom migration: append-only audit log with a hash chain, settings change notifications.

-- 1) audit_logs: each row stores sha256(prev_hash || canonical row). An advisory lock serialises
--    inserts so two concurrent writers cannot fork the chain.
CREATE OR REPLACE FUNCTION audit_logs_chain() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  previous text;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('audit_logs_chain'));
  SELECT hash INTO previous FROM audit_logs ORDER BY id DESC LIMIT 1;
  NEW.prev_hash := previous;
  NEW.hash := encode(
    sha256(convert_to(
      coalesce(previous, '') || '|' || NEW.at::text || '|' || NEW.actor_type || '|' ||
      coalesce(NEW.actor_id, '') || '|' || NEW.action || '|' || NEW.entity || '|' ||
      coalesce(NEW.entity_id, '') || '|' || coalesce(NEW.diff::text, ''),
      'UTF8')),
    'hex');
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_chain_trg BEFORE INSERT ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_chain();
--> statement-breakpoint
CREATE OR REPLACE FUNCTION audit_logs_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only (% blocked)', TG_OP USING ERRCODE = 'insufficient_privilege';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_update BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION audit_logs_immutable();
--> statement-breakpoint
CREATE TRIGGER audit_logs_no_truncate BEFORE TRUNCATE ON audit_logs
  FOR EACH STATEMENT EXECUTE FUNCTION audit_logs_immutable();
--> statement-breakpoint

-- 2) platform_settings: NOTIFY every process so SettingsService caches refresh at once (ADR-0015).
CREATE OR REPLACE FUNCTION platform_settings_notify() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  PERFORM pg_notify('settings_changed', NEW.key);
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER platform_settings_notify_trg AFTER INSERT OR UPDATE ON platform_settings
  FOR EACH ROW EXECUTE FUNCTION platform_settings_notify();
