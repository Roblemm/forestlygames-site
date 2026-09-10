ALTER TABLE discord_archived_messages ADD COLUMN attachment_summaries jsonb NOT NULL DEFAULT '[]'::jsonb;
--> statement-breakpoint
CREATE TABLE discord_video_summaries (
  message_id text NOT NULL REFERENCES discord_archived_messages(id) ON DELETE CASCADE,
  attachment_id text NOT NULL,
  guild_id text NOT NULL,
  channel_id text NOT NULL,
  filename text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  file_name text,
  summary jsonb,
  failures integer NOT NULL DEFAULT 0,
  last_error text,
  next_attempt_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (message_id, attachment_id)
);
--> statement-breakpoint
CREATE INDEX discord_video_summaries_pending_idx ON discord_video_summaries(next_attempt_at,created_at) WHERE status IN ('pending','processing','retry');
--> statement-breakpoint
CREATE TABLE discord_video_summary_daily (day date PRIMARY KEY, attempts integer NOT NULL DEFAULT 0);

--> statement-breakpoint
CREATE INDEX discord_archived_messages_summary_search_idx ON discord_archived_messages USING gin (to_tsvector('simple',attachment_summaries::text));
