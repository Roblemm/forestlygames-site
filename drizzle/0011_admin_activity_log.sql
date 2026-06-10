CREATE TABLE IF NOT EXISTS "admin_activity_log" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
  "project_name" text,
  "actor_label" text NOT NULL,
  "actor_user_id" text,
  "event_type" text NOT NULL,
  "summary" text NOT NULL,
  "target_type" text,
  "target_id" text,
  "before" jsonb,
  "after" jsonb,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "admin_activity_log_created_at_idx"
  ON "admin_activity_log" ("created_at" DESC);

CREATE INDEX IF NOT EXISTS "admin_activity_log_actor_user_id_idx"
  ON "admin_activity_log" ("actor_user_id", "created_at" DESC);

CREATE INDEX IF NOT EXISTS "admin_activity_log_project_id_idx"
  ON "admin_activity_log" ("project_id", "created_at" DESC);
