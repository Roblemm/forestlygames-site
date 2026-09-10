ALTER TABLE projects ADD COLUMN original_deadline date;
--> statement-breakpoint
-- Ignore malformed legacy snapshots without aborting the backfill.
CREATE FUNCTION forestly_history_date(value text) RETURNS date LANGUAGE plpgsql AS $$
BEGIN
  IF value IS NULL OR value !~ '^\d{4}-\d{2}-\d{2}$' THEN RETURN NULL; END IF;
  RETURN value::date;
EXCEPTION WHEN datetime_field_overflow OR invalid_datetime_format THEN RETURN NULL;
END;
$$;
--> statement-breakpoint
-- First observed deadline, not MIN(deadline): before precedes after within an event.
WITH events AS (
  SELECT project_id, created_at, id, "before", "after" FROM project_activity_log
  UNION ALL
  SELECT COALESCE(project_id, CASE WHEN target_type = 'project' AND target_id ~ '^[0-9a-fA-F-]{36}$' THEN target_id::uuid END), created_at, id, "before", "after"
  FROM admin_activity_log WHERE target_type = 'project' OR event_type LIKE 'mcp.projects.%'
), candidates AS (
  SELECT project_id, created_at, id, v.position,
    forestly_history_date(COALESCE(v.snapshot->>'targetDeadline', v.snapshot->>'target_deadline')) AS deadline
  FROM events CROSS JOIN LATERAL (VALUES (0, "before"), (1, "after")) AS v(position, snapshot)
), earliest AS (
  SELECT DISTINCT ON (project_id) project_id, deadline
  FROM candidates WHERE deadline IS NOT NULL
  ORDER BY project_id, created_at, position, id
)
UPDATE projects p SET original_deadline = e.deadline FROM earliest e WHERE p.id = e.project_id;
--> statement-breakpoint
-- Current target is the earliest available evidence only when history has none.
UPDATE projects SET original_deadline = target_deadline WHERE original_deadline IS NULL;
--> statement-breakpoint
DROP FUNCTION forestly_history_date(text);
--> statement-breakpoint
CREATE FUNCTION forestly_preserve_original_deadline() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    NEW.original_deadline := COALESCE(NEW.original_deadline, NEW.target_deadline);
  ELSE
    IF NEW.original_deadline IS DISTINCT FROM OLD.original_deadline THEN
      RAISE EXCEPTION 'Original Deadline is immutable; update Target Deadline instead.';
    END IF;
    -- Projects with no known deadline acquire their baseline when first scheduled.
    NEW.original_deadline := COALESCE(OLD.original_deadline, OLD.target_deadline, NEW.target_deadline);
  END IF;
  RETURN NEW;
END;
$$;
--> statement-breakpoint
CREATE TRIGGER projects_original_deadline_guard BEFORE INSERT OR UPDATE ON projects
FOR EACH ROW EXECUTE FUNCTION forestly_preserve_original_deadline();
