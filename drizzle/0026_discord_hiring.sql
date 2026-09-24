CREATE TABLE IF NOT EXISTS discord_hiring_applicants (
 thread_id text PRIMARY KEY, guild_id text NOT NULL, parent_id text NOT NULL,
 thread_name text NOT NULL, display_name text, role text, status text NOT NULL,
 queued boolean NOT NULL DEFAULT false, tier integer, rating integer,
 archived boolean NOT NULL DEFAULT false, observed_at timestamptz NOT NULL DEFAULT now(),
 CONSTRAINT hiring_tier_check CHECK(tier BETWEEN 1 AND 3),
 CONSTRAINT hiring_rating_check CHECK(rating BETWEEN 1 AND 10)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS hiring_queue_role_idx ON discord_hiring_applicants(guild_id,queued,role,rating);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS discord_applicant_notes (
 id uuid PRIMARY KEY, thread_id text NOT NULL REFERENCES discord_hiring_applicants(thread_id),
 note text NOT NULL, reason text NOT NULL, author_label text NOT NULL DEFAULT 'Forestly MCP owner',
 created_at timestamptz NOT NULL DEFAULT now()
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS hiring_notes_thread_idx ON discord_applicant_notes(thread_id,created_at,id);
