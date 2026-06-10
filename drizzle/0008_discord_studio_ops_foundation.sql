CREATE TABLE IF NOT EXISTS "discord_users" (
  "id" text PRIMARY KEY NOT NULL,
  "username" text,
  "global_name" text,
  "display_name" text,
  "avatar" text,
  "is_bot" boolean DEFAULT false NOT NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "developer_state" text DEFAULT 'unknown' NOT NULL,
  "joined_at" timestamp with time zone,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "discord_roles" (
  "id" text PRIMARY KEY NOT NULL,
  "guild_id" text NOT NULL,
  "name" text NOT NULL,
  "role_type" text DEFAULT 'unknown' NOT NULL,
  "color" integer,
  "position" integer,
  "is_managed" boolean DEFAULT false NOT NULL,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "discord_channels" (
  "id" text PRIMARY KEY NOT NULL,
  "guild_id" text NOT NULL,
  "parent_id" text,
  "parent_name" text,
  "name" text NOT NULL,
  "channel_type" text NOT NULL,
  "purpose" text DEFAULT 'unknown' NOT NULL,
  "mapped_project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
  "is_archived" boolean DEFAULT false NOT NULL,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "project_discord_links" (
  "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "guild_id" text NOT NULL,
  "channel_id" text REFERENCES "discord_channels"("id") ON DELETE SET NULL,
  "category_id" text REFERENCES "discord_channels"("id") ON DELETE SET NULL,
  "access_role_id" text REFERENCES "discord_roles"("id") ON DELETE SET NULL,
  "agreement_thread_id" text,
  "link_type" text DEFAULT 'project' NOT NULL,
  "source" text DEFAULT 'manual' NOT NULL,
  "created_by_discord_user_id" text REFERENCES "discord_users"("id") ON DELETE SET NULL,
  "notes" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "developer_project_memberships" (
  "discord_user_id" text NOT NULL REFERENCES "discord_users"("id") ON DELETE CASCADE,
  "project_id" uuid NOT NULL REFERENCES "projects"("id") ON DELETE CASCADE,
  "role_id" text REFERENCES "discord_roles"("id") ON DELETE SET NULL,
  "detected_source" text DEFAULT 'unknown' NOT NULL,
  "linked_commitment_id" uuid REFERENCES "commitments"("id") ON DELETE SET NULL,
  "is_active" boolean DEFAULT true NOT NULL,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_active_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "developer_project_memberships_discord_user_id_project_id_pk" PRIMARY KEY("discord_user_id","project_id")
);

CREATE TABLE IF NOT EXISTS "agreement_threads" (
  "thread_id" text PRIMARY KEY NOT NULL,
  "guild_id" text NOT NULL,
  "parent_channel_id" text REFERENCES "discord_channels"("id") ON DELETE SET NULL,
  "discord_user_id" text REFERENCES "discord_users"("id") ON DELETE SET NULL,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
  "status" text DEFAULT 'needs_review' NOT NULL,
  "last_agreement_post_at" timestamp with time zone,
  "linked_commitment_id" uuid REFERENCES "commitments"("id") ON DELETE SET NULL,
  "evidence" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "discord_message_activity_daily" (
  "day" date NOT NULL,
  "discord_user_id" text NOT NULL REFERENCES "discord_users"("id") ON DELETE CASCADE,
  "channel_id" text NOT NULL REFERENCES "discord_channels"("id") ON DELETE CASCADE,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
  "message_count" integer DEFAULT 0 NOT NULL,
  "first_message_at" timestamp with time zone,
  "last_message_at" timestamp with time zone,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
  CONSTRAINT "discord_message_activity_daily_day_discord_user_id_channel_id_pk" PRIMARY KEY("day","discord_user_id","channel_id")
);

CREATE TABLE IF NOT EXISTS "ops_risk_events" (
  "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  "stable_key" text NOT NULL UNIQUE,
  "risk_type" text NOT NULL,
  "severity" text DEFAULT 'medium' NOT NULL,
  "discord_user_id" text REFERENCES "discord_users"("id") ON DELETE SET NULL,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
  "evidence" jsonb,
  "status" text DEFAULT 'open' NOT NULL,
  "assigned_reviewer_discord_user_id" text REFERENCES "discord_users"("id") ON DELETE SET NULL,
  "first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
  "resolved_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "developer_warnings" (
  "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  "discord_user_id" text NOT NULL REFERENCES "discord_users"("id") ON DELETE CASCADE,
  "project_id" uuid REFERENCES "projects"("id") ON DELETE SET NULL,
  "warning_type" text NOT NULL,
  "severity" text DEFAULT 'medium' NOT NULL,
  "note" text NOT NULL,
  "evidence" jsonb,
  "issued_by_discord_user_id" text REFERENCES "discord_users"("id") ON DELETE SET NULL,
  "status" text DEFAULT 'open' NOT NULL,
  "acknowledged_at" timestamp with time zone,
  "resolved_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "bot_audit_log" (
  "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  "stable_key" text UNIQUE,
  "event_type" text NOT NULL,
  "action" text NOT NULL,
  "actor_discord_user_id" text REFERENCES "discord_users"("id") ON DELETE SET NULL,
  "target_type" text,
  "target_id" text,
  "guild_id" text,
  "channel_id" text,
  "before" jsonb,
  "after" jsonb,
  "metadata" jsonb,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "discord_sync_state" (
  "key" text PRIMARY KEY NOT NULL,
  "guild_id" text NOT NULL,
  "scope" text NOT NULL,
  "channel_id" text,
  "last_discord_snowflake" text,
  "last_successful_sync_at" timestamp with time zone,
  "last_error" text,
  "metadata" jsonb,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE IF NOT EXISTS "discord_bot_settings" (
  "key" text PRIMARY KEY NOT NULL,
  "value" text NOT NULL,
  "updated_by_discord_user_id" text REFERENCES "discord_users"("id") ON DELETE SET NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "idx_project_discord_links_project_id" ON "project_discord_links" ("project_id");
CREATE INDEX IF NOT EXISTS "idx_project_discord_links_channel_id" ON "project_discord_links" ("channel_id");
CREATE INDEX IF NOT EXISTS "idx_discord_message_activity_project_day" ON "discord_message_activity_daily" ("project_id","day");
CREATE INDEX IF NOT EXISTS "idx_ops_risk_events_status_type" ON "ops_risk_events" ("status","risk_type");
CREATE INDEX IF NOT EXISTS "idx_bot_audit_log_event_created" ON "bot_audit_log" ("event_type","created_at");
CREATE INDEX IF NOT EXISTS "idx_discord_sync_state_scope" ON "discord_sync_state" ("scope","guild_id");
