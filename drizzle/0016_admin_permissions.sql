CREATE TYPE admin_role AS ENUM ('owner', 'program_manager', 'project_manager');

CREATE TABLE admin_users (
  discord_user_id text PRIMARY KEY NOT NULL,
  role admin_role NOT NULL,
  display_name text,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  updated_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT admin_users_discord_user_id_fk FOREIGN KEY (discord_user_id) REFERENCES discord_users(id) ON DELETE CASCADE
);

CREATE TABLE admin_role_project_access (
  role admin_role NOT NULL,
  project_id uuid NOT NULL,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT admin_role_project_access_role_project_id_pk PRIMARY KEY (role, project_id),
  CONSTRAINT admin_role_project_access_project_id_fk FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);

CREATE TABLE admin_user_project_access (
  discord_user_id text NOT NULL,
  project_id uuid NOT NULL,
  is_project_lead boolean NOT NULL DEFAULT false,
  created_at timestamp with time zone NOT NULL DEFAULT now(),
  CONSTRAINT admin_user_project_access_discord_user_id_project_id_pk PRIMARY KEY (discord_user_id, project_id),
  CONSTRAINT admin_user_project_access_discord_user_id_fk FOREIGN KEY (discord_user_id) REFERENCES admin_users(discord_user_id) ON DELETE CASCADE,
  CONSTRAINT admin_user_project_access_project_id_fk FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
);
