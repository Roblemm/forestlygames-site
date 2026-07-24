CREATE TABLE IF NOT EXISTS "discord_archived_messages" (
  "id" text PRIMARY KEY NOT NULL,
  "guild_id" text NOT NULL,
  "channel_id" text NOT NULL,
  "parent_channel_id" text,
  "author_discord_user_id" text NOT NULL,
  "author_username" text,
  "author_display_name" text,
  "content" text DEFAULT '' NOT NULL,
  "embeds" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "attachments" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "referenced_message_id" text,
  "created_at" timestamp with time zone NOT NULL,
  "edited_at" timestamp with time zone,
  "first_archived_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "discord_archived_messages_guild_created_idx" ON "discord_archived_messages" ("guild_id", "created_at");
CREATE INDEX IF NOT EXISTS "discord_archived_messages_channel_created_idx" ON "discord_archived_messages" ("channel_id", "created_at");
CREATE INDEX IF NOT EXISTS "discord_archived_messages_author_created_idx" ON "discord_archived_messages" ("author_discord_user_id", "created_at");
CREATE INDEX IF NOT EXISTS "discord_archived_messages_content_search_idx" ON "discord_archived_messages" USING gin (to_tsvector('simple', "content"));

CREATE TABLE IF NOT EXISTS "discord_archive_jobs" (
  "id" uuid DEFAULT gen_random_uuid() PRIMARY KEY NOT NULL,
  "guild_id" text NOT NULL,
  "lookback_days" integer NOT NULL,
  "status" text DEFAULT 'pending' NOT NULL,
  "requested_by" text DEFAULT 'local' NOT NULL,
  "started_at" timestamp with time zone,
  "completed_at" timestamp with time zone,
  "last_error" text,
  "channels_total" integer DEFAULT 0 NOT NULL,
  "channels_completed" integer DEFAULT 0 NOT NULL,
  "messages_archived" integer DEFAULT 0 NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE INDEX IF NOT EXISTS "discord_archive_jobs_guild_status_idx" ON "discord_archive_jobs" ("guild_id", "status", "updated_at");
