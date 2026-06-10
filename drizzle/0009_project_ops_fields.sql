ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "start_date" date;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "target_deadline" date;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "actual_release_date" date;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "project_lead" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "priority" text DEFAULT 'normal' NOT NULL;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "notes" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "internal_notes" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "last_update" text;
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "archived_at" timestamp with time zone;

CREATE TABLE IF NOT EXISTS "project_activity_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE cascade,
  "event_type" text NOT NULL,
  "summary" text NOT NULL,
  "actor_label" text,
  "before" jsonb,
  "after" jsonb,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "project_activity_log_project_id_created_at_idx"
  ON "project_activity_log" ("project_id", "created_at" DESC);
