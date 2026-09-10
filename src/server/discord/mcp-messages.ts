import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { discordPostMessageInput, discordMcpDestination } from "../../lib/discord-mcp-contract";

type Dependencies = { db: Pick<ReturnType<typeof getDb>, "execute">; fetcher: typeof fetch; token: string | undefined };
/** Same bot credential and REST API as public-bot-log, with durable MCP intent/outcome auditing. */
export async function postOpsDiscordMessage(input: unknown, dependencies?: Dependencies) {
  const a = discordPostMessageInput.parse(input);
  const { db, fetcher, token } = dependencies ?? { db: getDb(), fetcher: fetch, token: process.env.DISCORD_BOT_TOKEN?.trim() };
  if (!token) throw new Error("Discord bot is not configured.");
  const payload = JSON.stringify(a);
  if (!a.dryRun) {
    const prior = await db.execute<{ matches: boolean; metadata: { state?: string }; after: unknown }>(sql`select event_type='mcp.discord.message' and metadata->'request'=${payload}::jsonb as matches,metadata,after from admin_activity_log where id=${a.requestId}::uuid`);
    if (prior.rows.length) {
      const row = prior.rows[0];
      if (!row.matches) throw new Error("Request ID was already used for a different operation.");
      return { requestId: a.requestId, replayed: true, state: row.metadata.state, message: row.after, instruction: "This request will not send again. If attempting or uncertain, inspect action status and channel history before considering another request." };
    }
  }
  const endpoint = `https://discord.com/api/v10/channels/${a.channelId}`;
  const headers = { authorization: `Bot ${token}`, "content-type": "application/json" };
  // Resolve live identity rather than relying solely on stale archive metadata.
  let channelResponse: Response;
  try { channelResponse = await fetcher(endpoint, { headers, redirect: "manual", signal: AbortSignal.timeout(10000) }); }
  catch { throw new Error("Discord channel preflight failed; no message was sent."); }
  if (!channelResponse.ok) throw new Error(`Discord channel preflight returned HTTP ${channelResponse.status}; no message was sent.`);
  const channel = await channelResponse.json() as { id?: string; guild_id?: string; type?: number; name?: string };
  if (channel.id !== a.channelId || channel.guild_id !== discordMcpDestination.guildId || channel.type !== 0) throw new Error("Discord destination identity/type did not match the approved logs channel.");
  const preview = { ...discordMcpDestination, channelName: channel.name, content: a.content, mentionsDisabled: true };
  if (a.dryRun) return { dryRun: true, ...preview, instruction: "No message sent. Preview validates channel visibility, not Send Messages permission. Set dryRun=false only for the requested message." };
  const inserted = await db.execute(sql`insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,metadata)
    values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner','mcp.discord.message',${a.reason},'discord_channel',${a.channelId},jsonb_build_object('request',${payload}::jsonb,'state','attempting','guildId',${discordMcpDestination.guildId}::text)) on conflict(id) do nothing returning id`);
  if (!inserted.rows.length) throw new Error("Request is already being processed. Read forestly_get_action_status.");
  try {
    // Never retry an ambiguous external POST. The persisted request ID prevents duplicate sends.
    const response = await fetcher(`${endpoint}/messages`, { method: "POST", headers, redirect: "manual", signal: AbortSignal.timeout(10000), body: JSON.stringify({ content: a.content, allowed_mentions: { parse: [], replied_user: false } }) });
    if (!response.ok) {
      // 4xx is a confirmed rejection; 5xx/redirects remain ambiguous. Return retry_after on 429, never spin.
      const state = response.status >= 400 && response.status < 500 ? "rejected" : "uncertain";
      let retryAfterSeconds: number | null = null;
      if (response.status === 429) {
        const rate = await response.json().catch(() => null) as { retry_after?: unknown } | null;
        if (typeof rate?.retry_after === "number" && Number.isFinite(rate.retry_after)) retryAfterSeconds = rate.retry_after;
      }
      await db.execute(sql`update admin_activity_log set metadata=metadata||${JSON.stringify({ state, upstreamStatus: response.status, retryAfterSeconds })}::jsonb where id=${a.requestId}::uuid`);
      return { requestId: a.requestId, state, upstreamStatus: response.status, retryAfterSeconds, instruction: state === "rejected" ? "Discord rejected this send. Resolve permissions or wait retryAfterSeconds before submitting a new request ID. This ID will not send again." : "Outcome uncertain. Inspect channel history and action status; do not blindly resend." };
    }
    const message = await response.json() as { id?: string; channel_id?: string };
    if (!message.id || !/^\d{15,22}$/.test(message.id) || message.channel_id !== a.channelId) throw new Error("Unverifiable Discord response.");
    const result = { id: message.id, ...preview, url: `https://discord.com/channels/${discordMcpDestination.guildId}/${a.channelId}/${message.id}` };
    await db.execute(sql`update admin_activity_log set after=${JSON.stringify(result)}::jsonb,metadata=metadata||jsonb_build_object('state','complete') where id=${a.requestId}::uuid`);
    return { requestId: a.requestId, state: "complete", message: result };
  } catch {
    await db.execute(sql`update admin_activity_log set metadata=metadata||jsonb_build_object('state','uncertain') where id=${a.requestId}::uuid`);
    throw new Error("Discord send outcome is uncertain. Inspect forestly_get_action_status and channel history; this request ID will not send again.");
  }
}
