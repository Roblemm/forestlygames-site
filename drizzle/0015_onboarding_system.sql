-- Post-join onboarding system: manager-driven onboarding, three-way agreement
-- sign-off, and open-role -> commitment linkage.

-- Open budget lines can now be "filled" by a specific commitment.
ALTER TABLE open_roles ADD COLUMN IF NOT EXISTS filled_by_commitment_id uuid;
ALTER TABLE open_roles
  ADD CONSTRAINT open_roles_filled_by_commitment_id_fk
  FOREIGN KEY (filled_by_commitment_id) REFERENCES commitments(id) ON DELETE SET NULL;

-- Agreement threads gain the manager sign-off + proposed-terms columns.
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS manager_id text;
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS open_role_id uuid;
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS proposed_role text;
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS proposed_amount_usd numeric(14, 2);
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS proposed_due_date date;
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS hire_agreed_at timestamp with time zone;
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS manager_agreed_at timestamp with time zone;
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS owner_agreed_at timestamp with time zone;
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS signoff_message_id text;
ALTER TABLE agreement_threads ADD COLUMN IF NOT EXISTS notes text;

ALTER TABLE agreement_threads
  ADD CONSTRAINT agreement_threads_manager_id_fk
  FOREIGN KEY (manager_id) REFERENCES discord_users(id) ON DELETE SET NULL;
ALTER TABLE agreement_threads
  ADD CONSTRAINT agreement_threads_open_role_id_fk
  FOREIGN KEY (open_role_id) REFERENCES open_roles(id) ON DELETE SET NULL;

-- One row per hire being onboarded to a project.
CREATE TABLE IF NOT EXISTS project_onboardings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  discord_user_id text NOT NULL,
  project_id uuid NOT NULL,
  manager_id text NOT NULL,
  role text,
  agreement_thread_id text,
  panel_channel_id text,
  panel_message_id text,
  channel_access_granted_at timestamp with time zone,
  status text NOT NULL DEFAULT 'in_progress',
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT project_onboardings_discord_user_id_fk FOREIGN KEY (discord_user_id) REFERENCES discord_users(id) ON DELETE CASCADE,
  CONSTRAINT project_onboardings_project_id_fk FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
  CONSTRAINT project_onboardings_manager_id_fk FOREIGN KEY (manager_id) REFERENCES discord_users(id) ON DELETE SET NULL,
  CONSTRAINT project_onboardings_agreement_thread_id_fk FOREIGN KEY (agreement_thread_id) REFERENCES agreement_threads(thread_id) ON DELETE SET NULL
);
