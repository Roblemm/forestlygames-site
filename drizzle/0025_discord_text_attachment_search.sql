CREATE INDEX IF NOT EXISTS discord_archived_messages_attachment_text_fts_idx ON discord_archived_messages USING gin (jsonb_to_tsvector('simple', attachments, '["string"]'::jsonb));
