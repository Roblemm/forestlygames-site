import {indexHiringThreads} from "./hiring-index";
import { eq, sql } from "drizzle-orm";
import { getDb } from "../../db";
import { discordChannels, discordSyncState } from "../../db/schema";
import { archiveBotToken, archiveGuildIds, boundedInteger, requireArchiveGuild } from "../../lib/discord-archive-config";
import { createArchiveRestClient } from "./archive-rest-client";
import { advanceCatchup, advanceHistory, type ArchiveCursor } from "./archive-pagination";
import { archiveDiscordRestMessages, assertStorageAvailable, discordRestChannelTypeName, restChannelPurpose, type DiscordRestChannel, type DiscordRestMessage } from "./message-archive";

type State = Record<string, unknown>;
type Rest = ReturnType<typeof createArchiveRestClient>;
const channelKey = (guild: string, channel: string) => `hosted:${guild}:channel:${channel}`;
const errorText = (error: unknown) => error instanceof Error && !("query" in error) ? error.message : "Archive database operation failed; inspect server/database health.";

async function state(key: string): Promise<State> {
  const [row] = await getDb().select({ metadata: discordSyncState.metadata }).from(discordSyncState).where(eq(discordSyncState.key, key)).limit(1);
  return row?.metadata ?? {};
}

async function save(key: string, guildId: string, scope: string, metadata: State, channelId: string | null = null, error: string | null = null) {
  await getDb().insert(discordSyncState).values({
    key, guildId, scope, channelId, metadata, lastError: error,
    lastDiscordSnowflake: typeof metadata.newestMessageId === "string" ? metadata.newestMessageId : null,
    lastSuccessfulSyncAt: error ? null : new Date(), updatedAt: new Date(),
  }).onConflictDoUpdate({ target: discordSyncState.key, set: {
    metadata, lastError: error, updatedAt: new Date(),
    lastDiscordSnowflake: typeof metadata.newestMessageId === "string" ? metadata.newestMessageId : null,
    // Failure preserves the last success instead of erasing the evidence of prior health.
    ...(error ? {} : { lastSuccessfulSyncAt: new Date() }),
  } });
}

export async function storeDiscordArchiveChannels(guildId: string, channels: DiscordRestChannel[], parents = new Map<string, string>()) {
  if(guildId === "1456519652279586992") await indexHiringThreads(guildId,channels);
  for (let i = 0; i < channels.length; i += 100) {
    const values = channels.slice(i, i + 100).map((channel) => ({
      id: channel.id, guildId, name: channel.name ?? channel.id, parentId: channel.parent_id ?? null,
      parentName: parents.get(channel.parent_id ?? "") ?? null,
      channelType: discordRestChannelTypeName(channel.type), purpose: restChannelPurpose(channel),
      isArchived: Boolean(channel.thread_metadata?.archived), updatedAt: new Date(),
    }));
    if (values.length) await getDb().insert(discordChannels).values(values).onConflictDoUpdate({
      target: discordChannels.id, set: {
        name: sql`excluded.name`, parentId: sql`excluded.parent_id`, parentName: sql`excluded.parent_name`,
        channelType: sql`excluded.channel_type`, isArchived: sql`excluded.is_archived`, updatedAt: new Date(),
      },
    });
  }
}

async function discover(guildId: string, rest: Rest) {
  const key = `hosted:${guildId}:discovery`;
  const previous = await state(key);
  // Refresh cheap channel heads every invocation; message reads are scheduled separately.
  try {
    const guild = await rest<{ id: string; name: string }>(`/guilds/${guildId}`);
    const channels = await rest<DiscordRestChannel[]>(`/guilds/${guildId}/channels`);
    const parents = new Map(channels.map((c) => [c.id, c.name ?? c.id]));
    await storeDiscordArchiveChannels(guildId, channels, parents);
    const active = await rest<{ threads: DiscordRestChannel[] }>(`/guilds/${guildId}/threads/active`);
    await storeDiscordArchiveChannels(guildId, active.threads, parents);
    await save(key, guildId, "hosted_archive_discovery", { completedAt: Date.now(), name: guild.name, heads: Object.fromEntries([...channels, ...active.threads].filter(c => c.last_message_id !== undefined).map(c => [c.id, c.last_message_id])) });
  } catch (error) {
    await save(key, guildId, "hosted_archive_discovery", previous, null, errorText(error));
    throw error;
  }
}

/** One archived-thread page per run, rotating parents and thread visibility independently. */
async function discoverArchived(guildId: string, rest: Rest) {
  const targets = await getDb().execute<{ id: string; name: string; kind: string }>(sql`
    select c.id, c.name, kinds.kind from discord_channels c
    cross join (values ('public'), ('private'), ('joined')) as kinds(kind)
    left join discord_sync_state s on s.key = 'hosted:' || c.guild_id || ':threads:' || c.id || ':' || kinds.kind
    where c.guild_id = ${guildId} and c.channel_type in ('GuildText','GuildAnnouncement','GuildForum','DiscordChannelType16')
      and (kinds.kind = 'public' or c.channel_type = 'GuildText')
    order by s.updated_at asc nulls first, c.id, kinds.kind limit 1
  `);
  const target = targets.rows[0];
  if (!target) return;
  const key = `hosted:${guildId}:threads:${target.id}:${target.kind}`;
  const prior = await state(key);
  const path = target.kind === "joined" ? "users/@me/threads/archived/private" : `threads/archived/${target.kind}`;
  const before = typeof prior.before === "string" ? `&before=${encodeURIComponent(prior.before)}` : "";
  try {
    const page = await rest<{ threads: DiscordRestChannel[]; has_more: boolean }>(`/channels/${target.id}/${path}?limit=100${before}`);
    await storeDiscordArchiveChannels(guildId, page.threads, new Map([[target.id, target.name]]));
    const last = page.threads.at(-1);
    const cursor = target.kind === "joined" ? last?.id : last?.thread_metadata?.archive_timestamp;
    if (page.has_more && (!cursor || cursor === prior.before)) throw new Error("Archived thread cursor did not advance.");
    await save(key, guildId, "hosted_archive_threads", { before: page.has_more ? cursor : null, hasMore: page.has_more }, target.id);
  } catch (error) {
    await save(key, guildId, "hosted_archive_threads", prior, target.id, errorText(error));
    throw error;
  }
}

async function syncChannel(guildId: string, channel: { id: string; parent_id: string | null; channel_type: string }, rest: Rest, pages: number, deadline: number, mode: "fresh" | "history", observedHead?: string | null) {
  const key = channelKey(guildId, channel.id);
  let cursor = await state(key) as ArchiveCursor;
  if (cursor.historyComplete && cursor.historyCompletedAt && Date.now() - Date.parse(cursor.historyCompletedAt) > 7 * 86400_000) {
    cursor = { ...cursor, historyComplete: false, historyBefore: undefined, historyCutoff: undefined, historyCompletedAt: undefined };
  }
  cursor.historyCutoff ??= new Date(Date.now() - 150 * 86400_000).toISOString();
  let imported = 0;
  const parent = channel.channel_type.includes("Thread") ? channel.parent_id : null;
  const read = async (before?: string) => {
    const messages = await rest<DiscordRestMessage[]>(`/channels/${channel.id}/messages?limit=100${before ? `&before=${before}` : ""}`);
    if (messages.some((m) => m.channel_id !== channel.id)) throw new Error("Discord returned a mismatched channel.");
    imported += await archiveDiscordRestMessages(messages, guildId, parent, deadline);
    return messages;
  };
  try {
    for (let i = 0; mode === "fresh" && i < pages && Date.now() + 1500 < deadline; i++) {
      if (!cursor.catchupBefore) cursor.catchupObservedHead = observedHead;
      const messages = await read(cursor.catchupBefore);
      cursor = advanceCatchup(cursor, messages);
      cursor.lastPolledAt = Date.now();
      if (!cursor.catchupBefore) {
        cursor.observedHead = cursor.catchupObservedHead;
        cursor.catchupObservedHead = undefined;
      }
      await save(key, guildId, "hosted_archive_channel", { ...cursor }, channel.id);
      if (!cursor.catchupBefore) break;
    }
    if (mode === "history" && !cursor.historyComplete && Date.now() + 1500 < deadline) {
      const messages = await read(cursor.historyBefore);
      cursor = advanceHistory(cursor, messages);
      cursor.historyPolledAt = Date.now();
      if (cursor.historyComplete) cursor.historyCompletedAt = new Date().toISOString();
      await save(key, guildId, "hosted_archive_channel", { ...cursor }, channel.id);
    }
    return imported;
  } catch (error) {
    await save(key, guildId, "hosted_archive_channel", { ...cursor }, channel.id, errorText(error));
    throw error;
  }
}

export type HostedArchiveResult = {
  guildId: string; imported: number; channelsScanned: number;
  freshnessQueued?: number; historyChannelsScanned?: number;
  failures: Array<{ id: string; error: string }>; deferred: boolean; skipped?: string;
};

/** Entire run has a database lease; legacy Gateway writes use independent cursor keys. */
export async function syncDiscordArchiveFromRest(guildId: string, options: { maxChannels?: number; maxPagesPerChannel?: number; deadline?: number } = {}): Promise<HostedArchiveResult> {
  requireArchiveGuild(process.env, guildId);
  const deadline = Math.min(options.deadline ?? Date.now() + 40_000, Date.now() + 40_000);
  const owner = crypto.randomUUID();
  const leaseKey = "hosted:archive:lease";
  const lease = await getDb().execute(sql`
    insert into discord_sync_state (key,guild_id,scope,metadata,updated_at)
    values (${leaseKey},${guildId},'hosted_archive_lease',jsonb_build_object('owner',${owner}::text,'expiresAt',${Date.now() + 120_000}::bigint),now())
    on conflict (key) do update set guild_id=excluded.guild_id,metadata=excluded.metadata,updated_at=now()
    where coalesce((discord_sync_state.metadata->>'expiresAt')::bigint,0) < ${Date.now()}
    returning key
  `);
  const result: HostedArchiveResult = { guildId, imported: 0, channelsScanned: 0, failures: [], deferred: false };
  if (!lease.rows.length) return { ...result, skipped: "Another hosted archive run holds the lease." };
  const key = `guild:${guildId}:hosted_archive_sync`;
  try {
    await save(key, guildId, "hosted_archive_sync", { running: true, startedAt: new Date().toISOString() }, null, "Run in progress; an expired lease with this state indicates interruption.");
    await assertStorageAvailable();
    const rateKey = "hosted:rate_limit:primary";
    const rateState = await state(rateKey);
    if (Number(rateState.until ?? 0) > 0 && Number(rateState.until) <= Date.now()) {
      await save(rateKey, guildId, "hosted_archive_rate_limit", { until: 0 });
    }
    const rest = createArchiveRestClient(archiveBotToken(process.env, guildId), deadline, fetch, {
      blockedUntil: Number(rateState.until ?? 0),
      onRateLimit: (until) => save(rateKey, guildId, "hosted_archive_rate_limit", { until }, null, "Discord rate limit; resume after persisted cooldown."),
    });
    try { await discover(guildId, rest); } catch (e) { result.failures.push({ id: "discovery", error: errorText(e) }); }
    const discovery = await state(`hosted:${guildId}:discovery`);
    const heads = (discovery.heads ?? {}) as Record<string, string | null>;
    const channels = await getDb().execute<{ id: string; parent_id: string | null; channel_type: string; metadata: ArchiveCursor | null; last_error: string | null; attempted: string | null }>(sql`
      select c.id,c.parent_id,c.channel_type,s.metadata,s.last_error,s.updated_at as attempted from discord_channels c
      left join discord_sync_state s on s.key = 'hosted:' || c.guild_id || ':channel:' || c.id
      where c.guild_id=${guildId} and c.channel_type in ('GuildText','GuildAnnouncement','GuildNewsThread','GuildPublicThread','GuildPrivateThread')
    `);
    const now = Date.now();
    const priority = (c: typeof channels.rows[number]) => {
      const m = c.metadata ?? {};
      // An inaccessible channel must not monopolize the active queue every invocation.
      if (c.last_error && now - Date.parse(c.attempted ?? '') < 3600_000) return 9;
      if (m.catchupBefore) return 0;
      const head = heads[c.id];
      if (head && head !== m.observedHead && head !== m.newestMessageId) return 1;
      if (!m.lastPolledAt || now - m.lastPolledAt >= 86400_000 || head === undefined) return 2;
      return 9;
    };
    const fresh = channels.rows.filter(c => priority(c) < 9).sort((a,b) =>
      priority(a) - priority(b) ||
      // Bootstrap the most recently active channels first, not the oldest channel IDs.
      (priority(a) === 1 ? (BigInt(heads[a.id]!) === BigInt(heads[b.id]!) ? 0 : BigInt(heads[a.id]!) > BigInt(heads[b.id]!) ? -1 : 1) : 0) ||
      Number(a.metadata?.lastPolledAt ?? 0) - Number(b.metadata?.lastPolledAt ?? 0) || a.id.localeCompare(b.id));
    result.freshnessQueued = fresh.length;
    result.historyChannelsScanned = 0;
    const cap = boundedInteger(options.maxChannels, 40, 100);
    const freshnessDeadline = deadline - 6000;
    for (const channel of fresh.slice(0, cap)) {
      if (Date.now() + 4000 >= freshnessDeadline) { result.deferred = true; break; }
      result.channelsScanned++;
      try { result.imported += await syncChannel(guildId, channel, rest, boundedInteger(options.maxPagesPerChannel, 2, 5), freshnessDeadline, "fresh", heads[channel.id]); }
      catch (e) { result.failures.push({ id: channel.id, error: errorText(e) }); }
    }
    if (fresh.length > result.channelsScanned) result.deferred = true;
    // Independent history fairness: frequent new messages no longer reset its queue position.
    const history = channels.rows.filter(c => !c.last_error && (!c.metadata?.historyComplete ||
      now - Date.parse(c.metadata.historyCompletedAt ?? '') > 7 * 86400_000))
      .sort((a,b) => Number(a.metadata?.historyPolledAt ?? 0) - Number(b.metadata?.historyPolledAt ?? 0) || a.id.localeCompare(b.id));
    for (const channel of history.slice(0, cap)) {
      if (Date.now() + 4000 >= deadline) { result.deferred = true; break; }
      result.historyChannelsScanned++;
      try { result.imported += await syncChannel(guildId, channel, rest, 1, deadline, "history"); }
      catch (e) { result.failures.push({ id: channel.id, error: errorText(e) }); }
    }
    if (Date.now() + 1500 < deadline) {
      try { await discoverArchived(guildId, rest); } catch (e) { result.failures.push({ id: "archived_threads", error: errorText(e) }); }
    }


  } catch (e) { result.failures.push({ id: guildId, error: errorText(e) }); }
  finally {
    try {
      await save(key, guildId, "hosted_archive_sync", { ...result, running: false, finishedAt: new Date().toISOString(), deletionPolicy: "Retained; current Discord existence unknown", editCoverage: "Active heads first; quiet latest-page reconciliation after 24 hours as budget permits; independent 150-day history sweep repeated seven days after completion" }, null, result.failures.length ? `${result.failures.length} archive operation(s) failed.` : null);
    } finally {
      await getDb().execute(sql`update discord_sync_state set metadata = jsonb_set(metadata,'{expiresAt}','0'::jsonb),updated_at=now() where key=${leaseKey} and metadata->>'owner'=${owner}`);
    }
  }
  return result;
}

export async function nextArchiveGuild(): Promise<string> {
  const ids = archiveGuildIds(process.env);
  const rows = await getDb().execute<{ guild_id: string }>(sql`
    select approved.guild_id from unnest(ARRAY[${sql.join(ids.map((id) => sql`${id}`), sql`, `)}]::text[]) approved(guild_id)
    left join discord_sync_state s on s.key='guild:' || approved.guild_id || ':hosted_archive_sync'
    order by s.updated_at asc nulls first, approved.guild_id limit 1
  `);
  return rows.rows[0].guild_id;
}
