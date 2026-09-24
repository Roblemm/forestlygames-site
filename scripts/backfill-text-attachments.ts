import { sql } from "drizzle-orm";
import { getDb } from "../src/db";
import { archiveGuildIds, archiveBotToken } from "../src/lib/discord-archive-config";
import { createArchiveRestClient } from "../src/server/discord/archive-rest-client";
import { archiveDiscordRestMessages, type DiscordRestMessage } from "../src/server/discord/message-archive";
// Run with the normal archive environment. Bounded and resumable; prints no source contents/URLs.
async function main() {
  const db = getDb(); let processed = 0, failed = 0;
  for (const guild of archiveGuildIds(process.env)) {
    const rows = await db.execute<{ id: string; channel_id: string; parent_channel_id: string | null }>(sql`
      SELECT id,channel_id,parent_channel_id FROM discord_archived_messages m
      WHERE guild_id=${guild} AND EXISTS (SELECT 1 FROM jsonb_array_elements(m.attachments) a
        WHERE coalesce(a->>'filename',a->>'name','') ~* '[.]txt$'
        AND coalesce(a->>'textStatus','') NOT IN ('complete','truncated','size_limit','url_not_allowed'))
      ORDER BY created_at DESC LIMIT 50`);
    for (const row of rows.rows) {
      try {
        const deadline = Date.now()+12000;
        const rest = createArchiveRestClient(archiveBotToken(process.env, guild), deadline);
        const message = await rest<DiscordRestMessage>(`/channels/${row.channel_id}/messages/${row.id}`);
        if (message.id !== row.id || message.channel_id !== row.channel_id) throw new Error("mismatch");
        await archiveDiscordRestMessages([message], guild, row.parent_channel_id, deadline); processed++;
      } catch (e) { failed++; const status = e instanceof Error ? e.message.match(/HTTP (\d{3})/)?.[1] : undefined; console.log(JSON.stringify({ failure: status ? `discord_http_${status}` : "backfill_error" })); }
    }
  }
  console.log(JSON.stringify({processed,failed}));
}
main().catch(() => { console.error("Text attachment backfill failed"); process.exitCode=1; });
