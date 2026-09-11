import { getDiscordChannelAccess } from "./mcp-channel-access";
import { resolveDiscordAllowedMentions } from "./mcp-mentions";
import { createHash } from "node:crypto";
import { sql } from "drizzle-orm";
import { getDb } from "../../db";
import { discordPostMessageInput } from "../../lib/discord-mcp-contract";

type Dependencies = { db: Pick<ReturnType<typeof getDb>, "execute">; fetcher: typeof fetch; token: string | undefined };
/** Same bot credential and REST API as public-bot-log, with durable MCP intent/outcome auditing. */
export async function postOpsDiscordMessage(input: unknown, dependencies?: Dependencies) {
  const startedAt = Date.now();
  const a = discordPostMessageInput.parse(input);
  const { db, fetcher, token } = dependencies ?? { db: getDb(), fetcher: fetch, token: (a.guildId && a.guildId === process.env.APPLICATION_GUILD_ID?.trim() ? process.env.APPLICATION_BOT_TOKEN : process.env.DISCORD_BOT_TOKEN)?.trim() };
  if (!token) throw new Error("Discord bot is not configured.");
  const files = (a.attachments ?? []).map(file => {
    const bytes = Buffer.from(file.dataBase64, "base64");
    if (bytes.toString("base64") !== file.dataBase64) throw new Error("Attachment base64 is not canonical; no message sent.");
    return { ...file, bytes, sha256: createHash("sha256").update(bytes).digest("hex") };
  });
  // Hash file contents for retry identity; never store/echo megabytes of base64 in the audit.
  const fileMetadata = files.map(f => ({ filename: f.filename, contentType: f.contentType, description: f.description, size: f.bytes.length, sha256: f.sha256 }));
  const payload = JSON.stringify({ ...a, ...(a.attachments ? { attachments: fileMetadata } : {}) });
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
  if (channel.id !== a.channelId || !channel.guild_id || (a.guildId && channel.guild_id !== a.guildId)) throw new Error("Discord destination did not match the requested server/channel; no message sent.");
  if (![0, 2, 5, 10, 11, 12, 13].includes(channel.type ?? -1)) throw new Error("This channel cannot receive messages directly. For a forum/media channel, choose an existing post/thread ID; categories and DMs are not supported.");
  const allowedUserMentions = a.allowedUserMentions ?? [];
  const allowedMentions = await resolveDiscordAllowedMentions(a.content, allowedUserMentions, {id:a.channelId,guild_id:channel.guild_id,type:channel.type!}, {fetcher,token,deadline:startedAt+23000});
  let replyAuthorId: string | undefined;
  if (a.replyToMessageId) {
    let targetResponse: Response;
    try { targetResponse = await fetcher(`${endpoint}/messages/${a.replyToMessageId}`, {headers,redirect:"manual",signal:AbortSignal.timeout(8000)}); }
    catch { throw new Error("Discord reply target preflight failed; no message sent."); }
    if (!targetResponse.ok) throw new Error(`Discord reply target returned HTTP ${targetResponse.status}; no message sent.`);
    const target = await targetResponse.json() as {id?:string;channel_id?:string;author?:{id?:string}};
    if (target.id !== a.replyToMessageId || target.channel_id !== a.channelId || !/^\d{17,20}$/.test(target.author?.id ?? "")) throw new Error("Reply target identity mismatch; no message sent.");
    replyAuthorId = target.author!.id!;
    if (a.pingReplyAuthor) {
      const access = await getDiscordChannelAccess({channelId:a.channelId,guildId:channel.guild_id,userIds:[replyAuthorId]}, {fetcher,token,deadline:startedAt+23000});
      if (access.users.length !== 1 || access.users[0].safeToMentionWithoutAdding !== true) throw new Error("Reply author ping blocked: confirmed channel access and existing thread membership are required; no message sent.");
      allowedMentions.replied_user = true;
    }
  }
  const preview = { guildId: channel.guild_id, channelId: a.channelId, channelName: channel.name, content: a.content, attachments: fileMetadata, mentionsDisabled: allowedUserMentions.length === 0 && !a.pingReplyAuthor, ...(a.replyToMessageId ? {replyToMessageId:a.replyToMessageId,replyAuthorId,pingReplyAuthor:a.pingReplyAuthor ?? false} : {}), allowedUserMentions, notificationDelivery: "Allowed user pings are requested, not confirmed delivered; Discord user notification settings apply." };
  if (a.dryRun) return { dryRun: true, ...preview, instruction: "No message sent. Preview validates channel visibility, not Send Messages, Send Messages in Threads or Attach Files permission; Discord enforces those at send time. Set dryRun=false only for the requested message." };
  if (Date.now() - startedAt > 25000) throw new Error("Discord preflight time budget exhausted; no message sent.");
  const inserted = await db.execute(sql`insert into admin_activity_log(id,actor_label,actor_user_id,event_type,summary,target_type,target_id,metadata)
    values(${a.requestId}::uuid,'Forestly MCP owner','forestly-owner','mcp.discord.message',${a.reason},'discord_channel',${a.channelId},jsonb_build_object('request',${payload}::jsonb,'state','attempting','guildId',${channel.guild_id}::text)) on conflict(id) do nothing returning id`);
  if (!inserted.rows.length) throw new Error("Request is already being processed. Read forestly_get_action_status.");
  try {
    // Never retry an ambiguous external POST. The persisted request ID prevents duplicate sends.
    const messagePayload = { content: a.content, allowed_mentions: allowedMentions, ...(a.replyToMessageId ? {message_reference:{type:0,message_id:a.replyToMessageId,channel_id:a.channelId,guild_id:channel.guild_id,fail_if_not_exists:true}} : {}), ...(files.length ? { attachments: files.map((f, i) => ({ id: i, filename: f.filename, description: f.description })) } : {}) };
    let body: string | FormData = JSON.stringify(messagePayload);
    let postHeaders: Record<string, string> = headers;
    if (files.length) {
      const form = new FormData();
      form.append("payload_json", JSON.stringify(messagePayload));
      files.forEach((f, i) => form.append(`files[${i}]`, new Blob([new Uint8Array(f.bytes)], { type: f.contentType }), f.filename));
      body = form;
      postHeaders = { authorization: `Bot ${token}` }; // fetch supplies the multipart boundary.
    }
    const response = await fetcher(`${endpoint}/messages`, { method: "POST", headers: postHeaders, redirect: "manual", signal: AbortSignal.timeout(15000), body });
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
    const message = await response.json() as { id?: string; channel_id?: string; attachments?: Array<{ id: string; filename: string; size: number; url: string; content_type?: string }> };
    if (!message.id || !/^\d{15,22}$/.test(message.id) || message.channel_id !== a.channelId) throw new Error("Unverifiable Discord response.");
    const result = { id: message.id, ...preview, uploadedAttachments: (message.attachments ?? []).map(f => ({ id: f.id, filename: f.filename, size: f.size, url: f.url, contentType: f.content_type })), url: `https://discord.com/channels/${channel.guild_id}/${a.channelId}/${message.id}` };
    await db.execute(sql`update admin_activity_log set after=${JSON.stringify(result)}::jsonb,metadata=metadata||jsonb_build_object('state','complete') where id=${a.requestId}::uuid`);
    return { requestId: a.requestId, state: "complete", message: result };
  } catch {
    await db.execute(sql`update admin_activity_log set metadata=metadata||jsonb_build_object('state','uncertain') where id=${a.requestId}::uuid`);
    throw new Error("Discord send outcome is uncertain. Inspect forestly_get_action_status and channel history; this request ID will not send again.");
  }
}
