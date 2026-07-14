CREATE INDEX IF NOT EXISTS "projects_studio_status_idx"
  ON "projects" ("owning_studio_id", "is_overhead", "status", "archived_at");

CREATE INDEX IF NOT EXISTS "admin_activity_actor_user_created_at_idx"
  ON "admin_activity_log" ("actor_user_id", "created_at");

CREATE INDEX IF NOT EXISTS "admin_activity_actor_label_created_at_idx"
  ON "admin_activity_log" ("actor_label", "created_at");

CREATE INDEX IF NOT EXISTS "commitments_project_status_due_date_idx"
  ON "commitments" ("project_id", "status", "due_date");

CREATE INDEX IF NOT EXISTS "commitments_project_agreement_review_idx"
  ON "commitments" ("project_id", "agreement_needs_review", "status");

CREATE INDEX IF NOT EXISTS "payments_commitment_status_paid_at_idx"
  ON "payments" ("commitment_id", "status", "paid_at");

CREATE INDEX IF NOT EXISTS "agreement_threads_project_user_created_at_idx"
  ON "agreement_threads" ("project_id", "discord_user_id", "created_at");
