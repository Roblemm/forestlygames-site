import { desc, eq, inArray, sql } from "drizzle-orm";
import type { Guild, Message } from "discord.js";

import { getDb } from "../../db";
import { discordArchivedMessages, discordArchiveJobs, discordChannels, discordSyncState } from "../../db/schema";

const DEFAULT_STORAGE_GUARD_MB = 400;
const FETCH_PAGE_SIZE = 100;
const DISCORD_FETCH_TIMEOUT_MS = 30_000;
const DISCORD_API_BASE = "https://discord.com/api/v10";

type ArchiveCheckpoint = {
  beforeMessageId?: string;
  newestMessageId?: string;
  backfillComplete?: boolean;
  lookbackDays?: number;
};

type ArchiveJob = typeof discordArchiveJobs.$inferSelect;

export type ArchiveBatchResult = {
  imported: number;
  failures: Array<{ id: string; error: string }>;
};

type DiscordRestChannel = {
  id: string;
  type: number;
  guild_id?: string;
  name?: string;
  parent_id?: string | null;
  thread_metadata?: { archived?: boolean } | null;
};

type DiscordRestUser = {
  id: string;
  username?: string;
  global_name?: string | null;
};

type DiscordRestMessage = {
  id: string;
  channel_id: string;
  author?: DiscordRestUser;
  member?: { nick?: string | null };
  content?: string;
  embeds?: Array<Record<string, unknown>>;
  attachments?: Array<Record<string, unknown>>;
  referenced_message?: { id?: string } | null;
  message_reference?: { message_id?: string } | null;
  timestamp: string;
  edited_timestamp?: string | null;
  type?: number;
};

type RestArchiveOptions = {
  lookbackHours?: number;
  maxChannels?: number;
  maxPagesPerChannel?: number;
  concurrency?: number;
};

export type RestArchiveSyncResult = ArchiveBatchResult & {
  channelsScanned: number;
  newestMessageAt: string | null;
};

/** Runs independent Discord channel work without allowing one inaccessible channel to abort the whole sync. */
export async function runArchiveBatch(
  ids: string[],
  concurrency: number,
  work: (id: string) => Promise<number>,
): Promise<ArchiveBatchResult> {
  let imported = 0;
  const failures: ArchiveBatchResult["failures"] = [];

  for (let i = 0; i < ids.length; i += concurrency) {
    const batch = ids.slice(i, i + concurrency);
    const settled = await Promise.all(
      batch.map(async (id) => {
        try {
          return { id, imported: await work(id), error: null as string | null };
        } catch (error) {
          return { id, imported: 0, error: error instanceof Error ? error.message : String(error) };
        }
      }),
    );
    for (const result of settled) {
      imported += result.imported;
      if (result.error) failures.push({ id: result.id, error: result.error });
    }
  }
  return { imported, failures };
}

async function withTimeout<T>(label: string, promise: Promise<T>, ms = DISCORD_FETCH_TIMEOUT_MS): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((_resolve, reject) => {
        timer = setTimeout(() => reject(new Error(`Timed out while ${label}`)), ms);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function discordRest<T>(path: string): Promise<T> {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) throw new Error("DISCORD_BOT_TOKEN is required for hosted Discord archive sync.");

  const result = await withTimeout(
    `Discord REST ${path}`,
    fetch(`${DISCORD_API_BASE}${path}`, { headers: { Authorization: `Bot ${token}` } }),
  );
  if (!result.ok) {
    const body = await result.text();
    throw new Error(`Discord REST ${path} failed (${result.status}): ${body}`);
  }
  return result.json() as Promise<T>;
}

function storageGuardBytes(): number {
  const configured = Number.parseInt(process.env.DISCORD_ARCHIVE_STORAGE_GUARD_MB ?? String(DEFAULT_STORAGE_GUARD_MB), 10);
  return Math.max(1, Number.isFinite(configured) ? configured : DEFAULT_STORAGE_GUARD_MB) * 1024 * 1024;
}

function checkpointKey(channelId: string): string {
  return `archive:channel:${channelId}`;
}

function discordRestChannelTypeName(type: number): string {
  switch (type) {
    case 0:
      return "GuildText";
    case 4:
      return "GuildCategory";
    case 5:
      return "GuildAnnouncement";
    case 10:
      return "GuildNewsThread";
    case 11:
      return "GuildPublicThread";
    case 12:
      return "GuildPrivateThread";
    case 15:
      return "GuildForum";
    default:
      return `DiscordChannelType${type}`;
  }
}

function restChannelPurpose(channel: DiscordRestChannel): string {
  if (channel.type === 4) return "category";
  const lower = channel.name?.toLowerCase() ?? "";
  if (lower.includes("agreement") || lower.includes("contract")) return "agreement";
  if (lower.includes("log")) return "log";
  return "unknown";
}

function serializableEmbeds(message: Message): Array<Record<string, unknown>> {
  return message.embeds.map((embed) => ({
    title: embed.title ?? null,
    description: embed.description ?? null,
    url: embed.url ?? null,
    timestamp: embed.timestamp ?? null,
    author: embed.author ? { name: embed.author.name, url: embed.author.url ?? null } : null,
    footer: embed.footer ? { text: embed.footer.text } : null,
    fields: embed.fields.map((field) => ({ name: field.name, value: field.value, inline: field.inline })),
  }));
}

function serializableAttachments(message: Message): Array<Record<string, unknown>> {
  return [...message.attachments.values()].map((attachment) => ({
    id: attachment.id,
    name: attachment.name,
    contentType: attachment.contentType,
    size: attachment.size,
    url: attachment.url,
    proxyUrl: attachment.proxyURL,
  }));
}

/** Stores text and metadata only. Discord deletes intentionally do not remove archived rows. */
export async function archiveDiscordMessage(message: Message): Promise<void> {
  if (!message.guild || message.system) return;

  const db = getDb();
  const parentChannelId = message.channel.isThread() ? message.channel.parentId : null;
  await db
    .insert(discordArchivedMessages)
    .values({
      id: message.id,
      guildId: message.guild.id,
      channelId: message.channel.id,
      parentChannelId,
      authorDiscordUserId: message.author.id,
      authorUsername: message.author.username,
      authorDisplayName: message.member?.displayName ?? message.author.globalName,
      content: message.content ?? "",
      embeds: serializableEmbeds(message),
      attachments: serializableAttachments(message),
      referencedMessageId: message.reference?.messageId ?? null,
      createdAt: message.createdAt,
      editedAt: message.editedAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordArchivedMessages.id,
      set: {
        authorUsername: message.author.username,
        authorDisplayName: message.member?.displayName ?? message.author.globalName,
        content: message.content ?? "",
        embeds: serializableEmbeds(message),
        attachments: serializableAttachments(message),
        referencedMessageId: message.reference?.messageId ?? null,
        editedAt: message.editedAt,
        updatedAt: new Date(),
      },
    });
}

async function archiveDiscordRestMessage(message: DiscordRestMessage, guildId: string, parentChannelId: string | null): Promise<void> {
  if (message.type && [7, 8, 9, 10, 11, 12].includes(message.type)) return;

  const author = message.author;
  if (!author?.id) return;

  const db = getDb();
  await db
    .insert(discordArchivedMessages)
    .values({
      id: message.id,
      guildId,
      channelId: message.channel_id,
      parentChannelId,
      authorDiscordUserId: author.id,
      authorUsername: author.username ?? null,
      authorDisplayName: message.member?.nick ?? author.global_name ?? null,
      content: message.content ?? "",
      embeds: message.embeds ?? [],
      attachments: message.attachments ?? [],
      referencedMessageId: message.message_reference?.message_id ?? message.referenced_message?.id ?? null,
      createdAt: new Date(message.timestamp),
      editedAt: message.edited_timestamp ? new Date(message.edited_timestamp) : null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordArchivedMessages.id,
      set: {
        authorUsername: author.username ?? null,
        authorDisplayName: message.member?.nick ?? author.global_name ?? null,
        content: message.content ?? "",
        embeds: message.embeds ?? [],
        attachments: message.attachments ?? [],
        referencedMessageId: message.message_reference?.message_id ?? message.referenced_message?.id ?? null,
        editedAt: message.edited_timestamp ? new Date(message.edited_timestamp) : null,
        updatedAt: new Date(),
      },
    });
}

async function upsertCheckpoint(guildId: string, channelId: string, checkpoint: ArchiveCheckpoint): Promise<void> {
  const db = getDb();
  await db
    .insert(discordSyncState)
    .values({
      key: checkpointKey(channelId),
      guildId,
      scope: "archive_channel",
      channelId,
      lastDiscordSnowflake: checkpoint.newestMessageId ?? null,
      lastSuccessfulSyncAt: new Date(),
      metadata: checkpoint,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordSyncState.key,
      set: {
        lastDiscordSnowflake: checkpoint.newestMessageId ?? null,
        lastSuccessfulSyncAt: new Date(),
        lastError: null,
        metadata: checkpoint,
        updatedAt: new Date(),
      },
    });
}

async function archiveStorageBytes(): Promise<number> {
  const db = getDb();
  const result = await db.execute<{ bytes: string }>(sql`select pg_database_size(current_database())::text as bytes`);
  return Number.parseInt(result.rows[0]?.bytes ?? "0", 10);
}

async function assertStorageAvailable(): Promise<void> {
  const bytes = await archiveStorageBytes();
  if (bytes >= storageGuardBytes()) {
    throw new Error(`Archive storage guard reached (${Math.round(bytes / 1024 / 1024)} MB). Increase DISCORD_ARCHIVE_STORAGE_GUARD_MB only after review.`);
  }
}

async function loadCheckpoint(channelId: string): Promise<ArchiveCheckpoint> {
  const db = getDb();
  const [row] = await db
    .select({ metadata: discordSyncState.metadata })
    .from(discordSyncState)
    .where(eq(discordSyncState.key, checkpointKey(channelId)))
    .limit(1);
  return (row?.metadata as ArchiveCheckpoint | null) ?? {};
}

async function archiveChannelHistory(guild: Guild, channelId: string, lookbackDays: number): Promise<number> {
  const channel = await withTimeout(`fetching archive channel ${channelId}`, guild.channels.fetch(channelId)).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return 0;

  const cutoff = Date.now() - lookbackDays * 24 * 60 * 60 * 1000;
  const checkpoint = await loadCheckpoint(channelId);
  if (checkpoint.backfillComplete && (checkpoint.lookbackDays ?? 0) >= lookbackDays) return 0;

  let before = checkpoint.beforeMessageId;
  let newestMessageId = checkpoint.newestMessageId;
  let archived = 0;

  while (true) {
    await assertStorageAvailable();
    const batch = await withTimeout(`fetching archive messages for ${channelId}`, channel.messages.fetch({ limit: FETCH_PAGE_SIZE, before }));
    if (batch.size === 0) break;

    let reachedCutoff = false;
    for (const message of batch.values()) {
      if (message.createdTimestamp < cutoff) {
        reachedCutoff = true;
        continue;
      }
      await archiveDiscordMessage(message);
      archived += 1;
      if (!newestMessageId || BigInt(message.id) > BigInt(newestMessageId)) newestMessageId = message.id;
    }

    const oldest = batch.last();
    before = oldest?.id;
    await upsertCheckpoint(guild.id, channelId, {
      beforeMessageId: before,
      newestMessageId,
      backfillComplete: false,
      lookbackDays,
    });

    if (!oldest || reachedCutoff || oldest.createdTimestamp < cutoff || batch.size < FETCH_PAGE_SIZE) break;
  }

  await upsertCheckpoint(guild.id, channelId, {
    beforeMessageId: before,
    newestMessageId,
    backfillComplete: true,
    lookbackDays,
  });
  return archived;
}

async function archiveTargetChannelIds(guildId: string): Promise<string[]> {
  const db = getDb();
  const result = await db.execute<{ id: string }>(sql`
    select c.id
    from discord_channels c
    left join discord_archived_messages m
      on m.guild_id = c.guild_id and m.channel_id = c.id
    where c.guild_id = ${guildId}
      and c.channel_type in ('GuildText', 'GuildPublicThread', 'GuildPrivateThread', 'GuildAnnouncement', 'GuildForum')
    group by c.id
    order by max(m.created_at) desc nulls last, c.id
  `);
  // Archived threads remain part of the requested history. Fetch failures are handled per target
  // and naturally leave inaccessible private threads out of the archive.
  return result.rows.map((row) => row.id);
}

async function syncRestChannels(guildId: string): Promise<void> {
  const channels = await discordRest<DiscordRestChannel[]>(`/guilds/${guildId}/channels`);
  const activeThreads = await discordRest<{ threads: DiscordRestChannel[]; members: unknown[] }>(`/guilds/${guildId}/threads/active`).catch(() => ({ threads: [] }));
  const parentNames = new Map(channels.map((channel) => [channel.id, channel.name ?? channel.id]));
  const db = getDb();

  for (const channel of [...channels, ...activeThreads.threads]) {
    const parentId = channel.parent_id ?? null;
    await db
      .insert(discordChannels)
      .values({
        id: channel.id,
        guildId,
        parentId,
        parentName: parentId ? parentNames.get(parentId) ?? null : null,
        name: channel.name ?? channel.id,
        channelType: discordRestChannelTypeName(channel.type),
        purpose: restChannelPurpose(channel),
        isArchived: Boolean(channel.thread_metadata?.archived),
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: discordChannels.id,
        set: {
          guildId,
          parentId,
          parentName: parentId ? parentNames.get(parentId) ?? null : null,
          name: channel.name ?? channel.id,
          channelType: discordRestChannelTypeName(channel.type),
          purpose: restChannelPurpose(channel),
          isArchived: Boolean(channel.thread_metadata?.archived),
          updatedAt: new Date(),
        },
      });
  }
}

async function parentChannelIdFor(channelId: string): Promise<string | null> {
  const [row] = await getDb()
    .select({ parentId: discordChannels.parentId })
    .from(discordChannels)
    .where(eq(discordChannels.id, channelId))
    .limit(1);
  return row?.parentId ?? null;
}

async function catchUpRestChannel(guildId: string, channelId: string, options: Required<Pick<RestArchiveOptions, "lookbackHours" | "maxPagesPerChannel">>): Promise<number> {
  const checkpoint = await loadCheckpoint(channelId);
  const parentChannelId = await parentChannelIdFor(channelId);
  const cutoff = Date.now() - options.lookbackHours * 60 * 60 * 1000;
  let after = checkpoint.newestMessageId;
  let newestMessageId = checkpoint.newestMessageId;
  let imported = 0;

  for (let page = 0; page < options.maxPagesPerChannel; page += 1) {
    await assertStorageAvailable();
    const query = after ? `after=${encodeURIComponent(after)}&limit=${FETCH_PAGE_SIZE}` : `limit=${FETCH_PAGE_SIZE}`;
    const messages = await discordRest<DiscordRestMessage[]>(`/channels/${channelId}/messages?${query}`);
    if (messages.length === 0) break;

    let newestInBatch = after;
    for (const message of messages) {
      const timestamp = new Date(message.timestamp).getTime();
      if (!after && timestamp < cutoff) continue;
      await archiveDiscordRestMessage(message, guildId, parentChannelId);
      imported += 1;
      if (!newestMessageId || BigInt(message.id) > BigInt(newestMessageId)) newestMessageId = message.id;
      if (!newestInBatch || BigInt(message.id) > BigInt(newestInBatch)) newestInBatch = message.id;
    }

    if (!newestInBatch || newestInBatch === after || messages.length < FETCH_PAGE_SIZE) break;
    after = newestInBatch;
  }

  if (newestMessageId && newestMessageId !== checkpoint.newestMessageId) {
    await upsertCheckpoint(guildId, channelId, {
      ...checkpoint,
      newestMessageId,
      backfillComplete: checkpoint.backfillComplete ?? false,
    });
  }
  return imported;
}

export async function syncDiscordArchiveFromRest(guildId: string, options: RestArchiveOptions = {}): Promise<RestArchiveSyncResult> {
  await syncRestChannels(guildId);

  const lookbackHours = Math.max(1, options.lookbackHours ?? 6);
  const maxPagesPerChannel = Math.max(1, options.maxPagesPerChannel ?? 2);
  const concurrency = Math.max(1, options.concurrency ?? 3);
  const targetIds = (await archiveTargetChannelIds(guildId)).slice(0, Math.max(1, options.maxChannels ?? 250));

  const result = await runArchiveBatch(targetIds, concurrency, async (channelId) =>
    catchUpRestChannel(guildId, channelId, { lookbackHours, maxPagesPerChannel }),
  );
  const status = await archiveStatus(guildId);

  await getDb()
    .insert(discordSyncState)
    .values({
      key: `guild:${guildId}:hosted_archive_sync`,
      guildId,
      scope: "hosted_archive_sync",
      metadata: {
        imported: result.imported,
        failures: result.failures,
        channelsScanned: targetIds.length,
        lookbackHours,
        maxPagesPerChannel,
      },
      lastError: result.failures.length ? `${result.failures.length} channel(s) failed during hosted archive sync.` : null,
      lastSuccessfulSyncAt: result.failures.length ? null : new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordSyncState.key,
      set: {
        metadata: {
          imported: result.imported,
          failures: result.failures,
          channelsScanned: targetIds.length,
          lookbackHours,
          maxPagesPerChannel,
        },
        lastError: result.failures.length ? `${result.failures.length} channel(s) failed during hosted archive sync.` : null,
        lastSuccessfulSyncAt: result.failures.length ? null : new Date(),
        updatedAt: new Date(),
      },
    });

  return {
    ...result,
    channelsScanned: targetIds.length,
    newestMessageAt: typeof status.newestMessageAt === "string" ? status.newestMessageAt : null,
  };
}

async function completedArchiveChannelIds(guildId: string): Promise<Set<string>> {
  const db = getDb();
  const result = await db.execute<{ channel_id: string }>(sql`
    select channel_id
    from discord_sync_state
    where guild_id = ${guildId}
      and scope = 'archive_channel'
      and coalesce((metadata->>'backfillComplete')::boolean, false)
  `);
  return new Set(result.rows.map((row) => row.channel_id));
}

export async function ensureArchiveJob(guildId: string, lookbackDays = 150, requestedBy = "worker", force = false): Promise<ArchiveJob> {
  const db = getDb();
  const [existing] = await db
    .select()
    .from(discordArchiveJobs)
    .where(inArray(discordArchiveJobs.status, ["pending", "running"]))
    .orderBy(desc(discordArchiveJobs.createdAt))
    .limit(1);
  if (existing && existing.guildId === guildId) return existing;

  if (!force) {
    const [completed] = await db
      .select()
      .from(discordArchiveJobs)
      .where(eq(discordArchiveJobs.guildId, guildId))
      .orderBy(desc(discordArchiveJobs.completedAt))
      .limit(1);
    if (completed?.status === "completed" && completed.lookbackDays >= lookbackDays) return completed;
  }

  const [created] = await db
    .insert(discordArchiveJobs)
    .values({ guildId, lookbackDays: Math.max(1, lookbackDays), requestedBy, status: "pending" })
    .returning();
  return created;
}

/** On restart, import only messages created after each completed channel's checkpoint. */
export async function catchUpMissedArchiveMessages(guild: Guild): Promise<ArchiveBatchResult> {
  const targetIds = await archiveTargetChannelIds(guild.id);
  const concurrency = 4;

  return runArchiveBatch(targetIds, concurrency, async (channelId) => {
    try {
        const checkpoint = await loadCheckpoint(channelId);
        if (!checkpoint.backfillComplete || !checkpoint.newestMessageId) return 0;
        const channel = await withTimeout(`fetching restart catch-up channel ${channelId}`, guild.channels.fetch(channelId)).catch(() => null);
        if (!channel?.isTextBased() || channel.isDMBased()) return 0;

        let after = checkpoint.newestMessageId;
        let count = 0;
        while (true) {
          const messages = await withTimeout(`fetching restart catch-up messages for ${channelId}`, channel.messages.fetch({ limit: FETCH_PAGE_SIZE, after }));
          if (messages.size === 0) break;
          for (const message of messages.values()) {
            await archiveDiscordMessage(message);
            count += 1;
            if (BigInt(message.id) > BigInt(after)) after = message.id;
          }
          if (messages.size < FETCH_PAGE_SIZE) break;
        }

        if (after !== checkpoint.newestMessageId) {
          await upsertCheckpoint(guild.id, channelId, { ...checkpoint, newestMessageId: after });
        }
        return count;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      const checkpoint = await loadCheckpoint(channelId);
      const db = getDb();
      await db
        .insert(discordSyncState)
        .values({
          key: checkpointKey(channelId),
          guildId: guild.id,
          scope: "archive_channel",
          channelId,
          lastDiscordSnowflake: checkpoint.newestMessageId ?? null,
          lastError: message,
          metadata: checkpoint,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({ target: discordSyncState.key, set: { lastError: message, updatedAt: new Date() } });
      throw error;
    }
  });
}

export async function runNextArchiveJob(guild: Guild): Promise<ArchiveJob | null> {
  const db = getDb();
  const [job] = await db
    .select()
    .from(discordArchiveJobs)
    .where(inArray(discordArchiveJobs.status, ["pending", "running"]))
    .orderBy(desc(discordArchiveJobs.createdAt))
    .limit(1);
  if (!job || job.guildId !== guild.id) return null;

  await db.update(discordArchiveJobs).set({ status: "running", startedAt: job.startedAt ?? new Date(), lastError: null, updatedAt: new Date() }).where(eq(discordArchiveJobs.id, job.id));

  try {
    const allTargetIds = await archiveTargetChannelIds(guild.id);
    const completedIds = await completedArchiveChannelIds(guild.id);
    const targets = allTargetIds.filter((channelId) => !completedIds.has(channelId));
    await db
      .update(discordArchiveJobs)
      .set({ channelsTotal: allTargetIds.length, channelsCompleted: completedIds.size, updatedAt: new Date() })
      .where(eq(discordArchiveJobs.id, job.id));
    let completed = completedIds.size;
    // Preserve prior progress when a worker restart resumes the same durable job.
    let messagesArchived = job.messagesArchived;

    for (const channelId of targets) {
      const count = await archiveChannelHistory(guild, channelId, job.lookbackDays);
      completed += 1;
      messagesArchived += count;
      await db
        .update(discordArchiveJobs)
        .set({ channelsCompleted: completed, messagesArchived, updatedAt: new Date() })
        .where(eq(discordArchiveJobs.id, job.id));
    }

    const [completedJob] = await db
      .update(discordArchiveJobs)
      .set({ status: "completed", completedAt: new Date(), channelsCompleted: completed, messagesArchived, updatedAt: new Date() })
      .where(eq(discordArchiveJobs.id, job.id))
      .returning();
    return completedJob;
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const [failedJob] = await db
      .update(discordArchiveJobs)
      .set({ status: "pending", lastError: message, updatedAt: new Date() })
      .where(eq(discordArchiveJobs.id, job.id))
      .returning();
    throw Object.assign(new Error(message), { job: failedJob });
  }
}

export async function archiveStatus(guildId: string): Promise<Record<string, unknown>> {
  const db = getDb();
  const [job] = await db.select().from(discordArchiveJobs).where(eq(discordArchiveJobs.guildId, guildId)).orderBy(desc(discordArchiveJobs.updatedAt)).limit(1);
  const rangeResult = await db.execute<{ messages: string; oldest: Date | null; newest: Date | null }>(sql`
    select count(*)::text as messages, min(created_at) as oldest, max(created_at) as newest
    from discord_archived_messages where guild_id = ${guildId}
  `);
  const range = rangeResult.rows[0];
  const bytes = await archiveStorageBytes();
  const iso = (value: Date | string | null | undefined) => {
    if (!value) return null;
    const parsed = value instanceof Date ? value : new Date(value);
    return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
  };
  return {
    job: job ?? null,
    messages: Number.parseInt(range?.messages ?? "0", 10),
    oldestMessageAt: iso(range?.oldest),
    newestMessageAt: iso(range?.newest),
    databaseBytes: bytes,
    storageGuardBytes: storageGuardBytes(),
  };
}
