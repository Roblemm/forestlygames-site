import {
  ChannelType,
  Client,
  Events,
  GatewayIntentBits,
  Partials,
  type Guild,
  type GuildMember,
  type Message,
  type Role,
} from "discord.js";
import { and, eq, sql } from "drizzle-orm";

import { getDb } from "../../db";
import {
  developerProjectMemberships,
  discordChannels,
  discordMessageActivityDaily,
  discordRoles,
  discordSyncState,
  discordUsers,
  projectDiscordLinks,
  projects,
} from "../../db/schema";
import { extractAndStore, extractChannelMessages, generateOpsSummary, type ChannelExtractionInput, type MessageInput } from "./ai-extractor";
import { hasAnyProjectDiscordLinks, runBasicOpsRiskDetectors } from "./ops-detectors";
import { recordBotAuditAndLog } from "./public-bot-log";
import { joinAllThreads } from "./thread-manager";
import { archiveDiscordMessage, catchUpMissedArchiveMessages, ensureArchiveJob, runNextArchiveJob } from "./message-archive";
import { loadEnvForCli } from "../env/load-env-for-cli";

loadEnvForCli();

const token = process.env.DISCORD_BOT_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;
const catchupDays = Number.parseInt(process.env.DISCORD_CATCHUP_DAYS ?? "14", 10);
const catchupMessageLimit = Number.parseInt(process.env.DISCORD_CATCHUP_MESSAGE_LIMIT ?? "500", 10);
const opsSummaryMessageLimit = Number.parseInt(process.env.DISCORD_OPS_SUMMARY_MESSAGE_LIMIT ?? "30", 10);
const opsSummaryConcurrency = Number.parseInt(process.env.DISCORD_OPS_SUMMARY_CONCURRENCY ?? "1", 10);
const archiveBackfillDays = Number.parseInt(process.env.DISCORD_ARCHIVE_BACKFILL_DAYS ?? "150", 10);
const enableMemberIntent = process.env.DISCORD_WORKER_ENABLE_MEMBER_INTENT === "true";

if (!token || !guildId) {
  console.error("Missing DISCORD_BOT_TOKEN or DISCORD_GUILD_ID");
  process.exit(1);
}

type CatchupSummary = {
  roles: number;
  channels: number;
  threads: number;
  members: number;
  messages: number;
  membershipRows: number;
  riskCreated: number;
  riskUpdated: number;
  detectorSkipped: number;
  warnings: string[];
};

const db = getDb();


function discordChannelTypeName(type: ChannelType): string {
  return ChannelType[type] ?? String(type);
}

type SyncableGuildChannel = {
  id: string;
  name: string;
  type: ChannelType;
  guild: Guild;
  parent?: { id: string; name: string } | null;
  isDMBased(): boolean;
  isThread(): boolean;
};

function channelPurpose(channel: SyncableGuildChannel): string {
  if (channel.type === ChannelType.GuildCategory) return "category";
  const lower = "name" in channel ? channel.name.toLowerCase() : "";
  if (lower.includes("agreement") || lower.includes("contract")) return "agreement";
  if (lower.includes("log")) return "log";
  return "unknown";
}

async function upsertDiscordUser(member: GuildMember): Promise<void> {
  await db
    .insert(discordUsers)
    .values({
      id: member.user.id,
      username: member.user.username,
      globalName: member.user.globalName,
      displayName: member.displayName,
      avatar: member.user.avatar,
      isBot: member.user.bot,
      isActive: true,
      joinedAt: member.joinedAt,
      lastSeenAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordUsers.id,
      set: {
        username: member.user.username,
        globalName: member.user.globalName,
        displayName: member.displayName,
        avatar: member.user.avatar,
        isBot: member.user.bot,
        isActive: true,
        joinedAt: member.joinedAt,
        lastSeenAt: new Date(),
        updatedAt: new Date(),
      },
    });
}

async function upsertRole(guild: Guild, role: Role): Promise<void> {
  await db
    .insert(discordRoles)
    .values({
      id: role.id,
      guildId: guild.id,
      name: role.name,
      roleType: role.name.toLowerCase().includes("project") ? "project_access" : "unknown",
      color: role.color,
      position: role.position,
      isManaged: role.managed,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordRoles.id,
      set: { guildId: guild.id, name: role.name, color: role.color, position: role.position, isManaged: role.managed, updatedAt: new Date() },
    });
}

async function upsertChannel(guild: Guild, channel: SyncableGuildChannel): Promise<void> {
  const parent = "parent" in channel ? channel.parent : null;
  const parentId = parent && "id" in parent ? parent.id : null;
  const parentName = parent && "name" in parent ? parent.name : null;
  await db
    .insert(discordChannels)
    .values({
      id: channel.id,
      guildId: guild.id,
      parentId,
      parentName,
      name: channel.name,
      channelType: discordChannelTypeName(channel.type),
      purpose: channelPurpose(channel),
      isArchived: false,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordChannels.id,
      set: { guildId: guild.id, parentId, parentName, name: channel.name, channelType: discordChannelTypeName(channel.type), purpose: channelPurpose(channel), isArchived: false, updatedAt: new Date() },
    });
}

async function upsertSyncState(input: {
  key: string;
  guildId: string;
  scope: string;
  channelId?: string | null;
  lastDiscordSnowflake?: string | null;
  metadata?: Record<string, unknown>;
  lastError?: string | null;
}): Promise<void> {
  await db
    .insert(discordSyncState)
    .values({
      key: input.key,
      guildId: input.guildId,
      scope: input.scope,
      channelId: input.channelId ?? null,
      lastDiscordSnowflake: input.lastDiscordSnowflake ?? null,
      lastSuccessfulSyncAt: input.lastError ? null : new Date(),
      lastError: input.lastError ?? null,
      metadata: input.metadata ?? null,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordSyncState.key,
      set: {
        lastDiscordSnowflake: input.lastDiscordSnowflake ?? null,
        lastSuccessfulSyncAt: input.lastError ? null : new Date(),
        lastError: input.lastError ?? null,
        metadata: input.metadata ?? null,
        updatedAt: new Date(),
      },
    });
}

async function syncGuildStructure(guild: Guild): Promise<Pick<CatchupSummary, "roles" | "channels">> {
  const [roles, channels] = await Promise.all([guild.roles.fetch(), guild.channels.fetch()]);
  for (const role of roles.values()) {
    if (role) await upsertRole(guild, role);
  }
  let channelCount = 0;
  for (const channel of channels.values()) {
    if (channel && "guild" in channel && !channel.isThread()) {
      await upsertChannel(guild, channel as SyncableGuildChannel);
      channelCount += 1;
    }
  }
  return { roles: roles.size, channels: channelCount };
}

async function syncMembers(guild: Guild): Promise<Pick<CatchupSummary, "members" | "membershipRows">> {
  if (!enableMemberIntent) {
    return { members: 0, membershipRows: 0 };
  }
  const links = await db.select().from(projectDiscordLinks).where(eq(projectDiscordLinks.guildId, guild.id));
  const roleLinks = links.filter((link) => link.accessRoleId);
  const members = await guild.members.fetch();
  let membershipRows = 0;
  for (const member of members.values()) {
    await upsertDiscordUser(member);
    for (const link of roleLinks) {
      if (!link.accessRoleId || !member.roles.cache.has(link.accessRoleId)) continue;
      await db
        .insert(developerProjectMemberships)
        .values({ discordUserId: member.user.id, projectId: link.projectId, roleId: link.accessRoleId, detectedSource: "role_catchup", isActive: true, updatedAt: new Date() })
        .onConflictDoUpdate({
          target: [developerProjectMemberships.discordUserId, developerProjectMemberships.projectId],
          set: { roleId: link.accessRoleId, detectedSource: "role_catchup", isActive: true, updatedAt: new Date() },
        });
      membershipRows += 1;
    }
  }
  return { members: members.size, membershipRows };
}

async function recordMessageActivity(message: Message, projectId: string | null): Promise<boolean> {
  if (!message.guild || message.author.bot) return false;
  const createdAt = message.createdAt;
  const day = createdAt.toISOString().slice(0, 10);

  await db
    .insert(discordUsers)
    .values({ id: message.author.id, username: message.author.username, globalName: message.author.globalName, avatar: message.author.avatar, isBot: message.author.bot, lastSeenAt: createdAt, updatedAt: new Date() })
    .onConflictDoUpdate({ target: discordUsers.id, set: { username: message.author.username, globalName: message.author.globalName, avatar: message.author.avatar, isBot: message.author.bot, isActive: true, lastSeenAt: createdAt, updatedAt: new Date() } });

  await db
    .insert(discordMessageActivityDaily)
    .values({ day, discordUserId: message.author.id, channelId: message.channel.id, projectId, messageCount: 1, firstMessageAt: createdAt, lastMessageAt: createdAt, updatedAt: new Date() })
    .onConflictDoUpdate({
      target: [discordMessageActivityDaily.day, discordMessageActivityDaily.discordUserId, discordMessageActivityDaily.channelId],
      set: { projectId, messageCount: sql`${discordMessageActivityDaily.messageCount} + 1`, lastMessageAt: createdAt, updatedAt: new Date() },
    });

  if (projectId) {
    await db
      .insert(developerProjectMemberships)
      .values({ discordUserId: message.author.id, projectId, detectedSource: "message_activity", lastActiveAt: createdAt, isActive: true, updatedAt: new Date() })
      .onConflictDoUpdate({ target: [developerProjectMemberships.discordUserId, developerProjectMemberships.projectId], set: { detectedSource: "message_activity", lastActiveAt: createdAt, isActive: true, updatedAt: new Date() } });
  }

  return true;
}

async function catchUpChannel(
  guild: Guild,
  channelId: string,
  projectId: string,
  projectName: string,
): Promise<number> {
  const channel = await guild.channels.fetch(channelId).catch(() => null);
  if (!channel?.isTextBased() || channel.isDMBased()) return 0;

  const [syncRow] = await db
    .select({ lastDiscordSnowflake: discordSyncState.lastDiscordSnowflake })
    .from(discordSyncState)
    .where(eq(discordSyncState.key, `channel:${channelId}:messages`))
    .limit(1);

  const storedSnowflake = syncRow?.lastDiscordSnowflake ?? null;
  const cutoff = Date.now() - Math.max(catchupDays, 1) * 24 * 60 * 60 * 1000;
  const channelName = "name" in channel ? channel.name : channelId;
  const aiBuffer: MessageInput[] = [];
  let imported = 0;
  let newestSnowflake: string | null = storedSnowflake;

  if (storedSnowflake) {
    // Resume from last seen snowflake — only process messages newer than last run
    let after: string = storedSnowflake;
    while (imported < catchupMessageLimit) {
      const batch = await channel.messages.fetch({ limit: Math.min(100, catchupMessageLimit - imported), after });
      if (batch.size === 0) break;
      for (const message of batch.values()) {
        const recorded = await recordMessageActivity(message, projectId);
        if (!recorded) continue;
        imported++;
        if (!newestSnowflake || BigInt(message.id) > BigInt(newestSnowflake)) newestSnowflake = message.id;
        if (message.content?.trim() && !message.author.bot) {
          aiBuffer.push({ author: message.author.username, content: message.content, timestamp: new Date(message.createdTimestamp).toISOString() });
        }
      }
      // With `after`, Discord returns ascending order; last() is the newest in the batch
      after = batch.last()?.id ?? after;
      if (batch.size < 100) break;
    }
  } else {
    // First run for this channel — use date-based cutoff, fetching backward from now
    let before: string | undefined;
    while (imported < catchupMessageLimit) {
      const batch = await channel.messages.fetch({ limit: Math.min(100, catchupMessageLimit - imported), before });
      if (batch.size === 0) break;
      for (const message of batch.values()) {
        if (message.createdTimestamp < cutoff) continue;
        const recorded = await recordMessageActivity(message, projectId);
        if (!recorded) continue;
        imported++;
        if (!newestSnowflake || BigInt(message.id) > BigInt(newestSnowflake)) newestSnowflake = message.id;
        if (message.content?.trim() && !message.author.bot) {
          aiBuffer.push({ author: message.author.username, content: message.content, timestamp: new Date(message.createdTimestamp).toISOString() });
        }
      }
      const oldest = batch.last();
      before = oldest?.id;
      if (!oldest || oldest.createdTimestamp < cutoff || batch.size < 100) break;
    }
    // `before`-based fetch returns newest→oldest; reverse so AI sees chronological order
    aiBuffer.reverse();
  }

  await upsertSyncState({
    key: `channel:${channelId}:messages`,
    guildId: guild.id,
    scope: "channel_messages",
    channelId,
    lastDiscordSnowflake: newestSnowflake,
    metadata: { imported, catchupDays },
  });

  if (aiBuffer.length > 0) {
    console.log(`[discord worker] extracting ops from ${aiBuffer.length} messages in ${channelName}…`);
    await extractAndStore(projectId, projectName, channelName, aiBuffer).catch(console.error);
  }

  return imported;
}

async function catchUpMessages(guild: Guild): Promise<number> {
  const links = await db
    .select({ projectId: projectDiscordLinks.projectId, channelId: projectDiscordLinks.channelId, projectName: projects.name })
    .from(projectDiscordLinks)
    .innerJoin(projects, eq(projectDiscordLinks.projectId, projects.id))
    .where(and(eq(projectDiscordLinks.guildId, guild.id), sql`${projectDiscordLinks.channelId} is not null`));

  let total = 0;
  for (const link of links) {
    if (!link.channelId) continue;
    total += await catchUpChannel(guild, link.channelId, link.projectId, link.projectName);
  }
  return total;
}

async function scanAllChannelsForSummary(guild: Guild): Promise<void> {
  const cutoff = Date.now() - Math.max(catchupDays, 1) * 24 * 60 * 60 * 1000;

  // Fetch all text channels (non-archived) from the DB (synced earlier in startup)
  const dbChannels = await db
    .select({ id: discordChannels.id, name: discordChannels.name, parentName: discordChannels.parentName, channelType: discordChannels.channelType })
    .from(discordChannels)
    .where(and(eq(discordChannels.guildId, guild.id), sql`${discordChannels.isArchived} = false`));

  const textTypes = new Set(["GuildText", "GuildPublicThread", "GuildPrivateThread", "GuildAnnouncement", "GuildForum"]);
  const scanable = dbChannels.filter((c) => textTypes.has(c.channelType));

  console.log(`[discord worker] ops-summary scan: ${scanable.length} channels to process`);

  const channelExtractions: ChannelExtractionInput[] = [];
  const CONCURRENCY = Math.max(1, opsSummaryConcurrency);

  for (let i = 0; i < scanable.length; i += CONCURRENCY) {
    const batch = scanable.slice(i, i + CONCURRENCY);
    await Promise.all(
      batch.map(async (dbCh) => {
        try {
          const channel = await guild.channels.fetch(dbCh.id).catch(() => null);
          if (!channel?.isTextBased() || channel.isDMBased()) return;

          // Check for stored snowflake for incremental scanning
          const [syncRow] = await db
            .select({ lastDiscordSnowflake: discordSyncState.lastDiscordSnowflake })
            .from(discordSyncState)
            .where(eq(discordSyncState.key, `summary:channel:${dbCh.id}`))
            .limit(1);

          const storedSnowflake = syncRow?.lastDiscordSnowflake ?? null;
          const aiBuffer: MessageInput[] = [];
          let newestSnowflake: string | null = storedSnowflake;

          if (storedSnowflake) {
            let after = storedSnowflake;
            while (aiBuffer.length < opsSummaryMessageLimit) {
              const batch2 = await channel.messages.fetch({ limit: Math.min(100, opsSummaryMessageLimit - aiBuffer.length), after });
              if (batch2.size === 0) break;
              for (const msg of batch2.values()) {
                if (msg.author.bot || !msg.content?.trim()) continue;
                aiBuffer.push({ author: msg.author.username, content: msg.content, timestamp: new Date(msg.createdTimestamp).toISOString() });
                if (!newestSnowflake || BigInt(msg.id) > BigInt(newestSnowflake)) newestSnowflake = msg.id;
              }
              after = batch2.last()?.id ?? after;
              if (batch2.size < 100) break;
            }
          } else {
            let before: string | undefined;
            while (aiBuffer.length < opsSummaryMessageLimit) {
              const batch2 = await channel.messages.fetch({ limit: Math.min(100, opsSummaryMessageLimit - aiBuffer.length), before });
              if (batch2.size === 0) break;
              let hitCutoff = false;
              for (const msg of batch2.values()) {
                if (msg.createdTimestamp < cutoff) { hitCutoff = true; continue; }
                if (msg.author.bot || !msg.content?.trim()) continue;
                aiBuffer.push({ author: msg.author.username, content: msg.content, timestamp: new Date(msg.createdTimestamp).toISOString() });
                if (!newestSnowflake || BigInt(msg.id) > BigInt(newestSnowflake)) newestSnowflake = msg.id;
              }
              const oldest = batch2.last();
              before = oldest?.id;
              if (!oldest || oldest.createdTimestamp < cutoff || hitCutoff || batch2.size < 100) break;
            }
            aiBuffer.reverse();
          }

          if (aiBuffer.length === 0) return;
          console.log(`[discord worker] ops-summary: processing #${dbCh.name} (${aiBuffer.length} msgs)`);
          const extraction = await extractChannelMessages(aiBuffer, dbCh.name, dbCh.parentName ?? dbCh.name);
          if (!extraction) return;

          // Only advance the checkpoint after the AI call succeeds. If Ollama
          // times out or the worker is stopped, the next run will retry this
          // channel instead of silently skipping unsummarized messages.
          await upsertSyncState({
            key: `summary:channel:${dbCh.id}`,
            guildId: guild.id,
            scope: "summary_channel",
            channelId: dbCh.id,
            lastDiscordSnowflake: newestSnowflake,
            metadata: { scanned: aiBuffer.length },
          });

          const hasData =
            (extraction.decisions?.length ?? 0) +
            (extraction.action_items?.length ?? 0) +
            (extraction.blockers?.length ?? 0) +
            (extraction.budget_mentions?.length ?? 0) +
            (extraction.hiring_needs?.length ?? 0) > 0;

          if (hasData) {
            channelExtractions.push({ channelName: dbCh.name, parentName: dbCh.parentName, extraction, messageCount: aiBuffer.length });
            console.log(`[discord worker] ops-summary: extracted data from #${dbCh.name} (${aiBuffer.length} msgs)`);
          }
        } catch (err) {
          console.error(`[discord worker] ops-summary scan error for ${dbCh.id}:`, err);
        }
      }),
    );
    console.log(`[discord worker] ops-summary scan progress: ${Math.min(i + CONCURRENCY, scanable.length)}/${scanable.length} channels, ${channelExtractions.length} with data`);
  }

  console.log(`[discord worker] ops-summary: generating narrative from ${channelExtractions.length} channels with data`);
  const narrative = await generateOpsSummary(channelExtractions);

  await upsertSyncState({
    key: `guild:${guild.id}:ops_summary`,
    guildId: guild.id,
    scope: "ops_summary",
    metadata: {
      generatedAt: new Date().toISOString(),
      channelsScanned: scanable.length,
      channelsWithData: channelExtractions.length,
      narrative,
      channelExtractions,
    },
  });

  console.log(`[discord worker] ops-summary stored (${channelExtractions.length} channels with data, ${scanable.length} total scanned)`);
}

async function runStartupCatchup(guild: Guild): Promise<CatchupSummary> {
  const warnings: string[] = [];
  const hasLinks = await hasAnyProjectDiscordLinks();
  if (!hasLinks) warnings.push("No project Discord links configured; message catch-up and detectors are scaffolded only.");

  console.log("[discord worker] startup: syncing guild structure");
  const structure = await syncGuildStructure(guild);
  console.log(`[discord worker] startup: synced ${structure.roles} roles and ${structure.channels} channels`);
  console.log("[discord worker] startup: syncing members and joining threads");
  const [memberSummary, threads] = await Promise.all([syncMembers(guild), joinAllThreads(guild)]);
  console.log(`[discord worker] startup: synced ${memberSummary.members} members and joined ${threads} threads`);
  console.log("[discord worker] startup: catching up linked project messages");
  const messages = hasLinks ? await catchUpMessages(guild) : 0;
  console.log(`[discord worker] startup: caught up ${messages} linked project messages`);
  console.log("[discord worker] startup: running risk detectors");
  const risks = await runBasicOpsRiskDetectors({ activityLookbackDays: catchupDays }).catch((error) => {
    console.error("[discord worker] startup: risk detectors failed", error);
    warnings.push("Risk detectors failed during startup; summary scan still ran.");
    return { created: 0, updated: 0, skipped: 0 };
  });
  console.log("[discord worker] startup: launching all-channel ops summary scan");
  // Generate ops summary in background after structure is synced (channels in DB)
  scanAllChannelsForSummary(guild).catch((e) => console.error("[discord worker] ops-summary generation failed", e));

  const summary: CatchupSummary = {
    roles: structure.roles,
    channels: structure.channels,
    threads,
    members: memberSummary.members,
    membershipRows: memberSummary.membershipRows,
    messages,
    riskCreated: risks.created,
    riskUpdated: risks.updated,
    detectorSkipped: risks.skipped,
    warnings,
  };

  await upsertSyncState({ key: `guild:${guild.id}:startup`, guildId: guild.id, scope: "guild_startup", metadata: summary });
  return summary;
}

function summaryText(s: CatchupSummary): string {
  const parts = [
    `synced ${s.members} members`,
    `${s.roles} roles`,
    `${s.channels} channels`,
    `joined ${s.threads} threads`,
    `${s.membershipRows} project memberships`,
    `${s.messages} recent messages`,
    `${s.riskCreated} risk events created`,
    `${s.riskUpdated} risk events refreshed`,
  ];
  if (s.detectorSkipped > 0) parts.push("detectors waiting for project mappings");
  if (s.warnings.length > 0) parts.push(s.warnings.join(" "));
  return parts.join("; ");
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildMessageTyping,
    ...(enableMemberIntent ? [GatewayIntentBits.GuildMembers] : []),
  ],
  partials: [Partials.Channel, Partials.Message],
});

let archiveJobRunning = false;
async function runPendingArchiveJob(guild: Guild): Promise<void> {
  if (archiveJobRunning) return;
  archiveJobRunning = true;
  try {
    const job = await runNextArchiveJob(guild);
    if (job) console.log(`[discord archive] job ${job.id} ${job.status}: ${job.messagesArchived} messages across ${job.channelsCompleted}/${job.channelsTotal} channels`);
  } catch (error) {
    console.error("[discord archive] backfill paused; it will resume on the next worker poll", error);
  } finally {
    archiveJobRunning = false;
  }
}

client.once(Events.ClientReady, async () => {
  const guild = await client.guilds.fetch(guildId);
  console.log(`[discord worker] connected as ${client.user?.tag ?? client.user?.id}`);
  console.log(`[discord worker] catch-up window ${catchupDays} day(s), message limit ${catchupMessageLimit}/channel`);
  console.log(`[discord worker] ops summary message limit ${opsSummaryMessageLimit}/channel, concurrency ${Math.max(1, opsSummaryConcurrency)}`);
  console.log(`[discord archive] configured initial backfill: ${archiveBackfillDays} day(s), storage guard ${process.env.DISCORD_ARCHIVE_STORAGE_GUARD_MB ?? "400"} MB`);

  // Restore message archiving independently of the slower ops-summary startup work.
  const archiveJob = await ensureArchiveJob(guild.id, Math.max(1, archiveBackfillDays), "worker-startup");
  if (archiveJob.status === "completed") {
    void catchUpMissedArchiveMessages(guild)
      .then(({ imported, failures }) => console.log(`[discord archive] restart catch-up imported ${imported} missed message(s); ${failures.length} channel(s) need retry`))
      .catch((error) => console.error("[discord archive] restart catch-up failed", error));
  } else {
    void runPendingArchiveJob(guild);
  }
  setInterval(() => void runPendingArchiveJob(guild), 30_000).unref();

  try {
    const summary = await runStartupCatchup(guild);
    const text = summaryText(summary);
    console.log(`[discord worker] ${text}`);
    await recordBotAuditAndLog({
      stableKey: `worker-startup:${guild.id}:${new Date().toISOString().slice(0, 10)}`,
      eventType: "worker_startup",
      action: "startup_catchup",
      guildId: guild.id,
      summary: `Discord worker startup: ${text}`,
      metadata: summary,
      embed: { title: "Discord worker startup", description: text, color: summary.riskCreated > 0 ? 0xd4a254 : 0x5fca94, timestamp: new Date().toISOString() },
    });
  } catch (error) {
    console.error("[discord worker] startup catch-up failed", error);
    await upsertSyncState({ key: `guild:${guildId}:startup`, guildId, scope: "guild_startup", lastError: error instanceof Error ? error.message : String(error) }).catch((stateError) =>
      console.error("[discord worker] failed to record startup error", stateError),
    );
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild) return;
  await archiveDiscordMessage(message).catch((err) => console.error("[discord archive] message insert failed", err));
  if (message.author.bot) return;

  const channelId = message.channel.id;
  const [link] = await db
    .select({ projectId: projectDiscordLinks.projectId, projectName: projects.name })
    .from(projectDiscordLinks)
    .innerJoin(projects, eq(projectDiscordLinks.projectId, projects.id))
    .where(eq(projectDiscordLinks.channelId, channelId))
    .limit(1);

  await recordMessageActivity(message, link?.projectId ?? null).catch((err) => console.error("[discord worker] message activity failed", err));
});

client.on(Events.MessageUpdate, async (_oldMessage, updatedMessage) => {
  if (!updatedMessage.guild) return;
  const message = updatedMessage.partial ? await updatedMessage.fetch().catch(() => null) : updatedMessage;
  if (message) await archiveDiscordMessage(message).catch((err) => console.error("[discord archive] message update failed", err));
});

client.on(Events.ThreadCreate, async (thread) => {
  console.log(`[discord worker] new thread: ${thread.name} (${thread.id})`);
  // Upsert the thread channel record
  const db2 = getDb();
  await db2
    .insert(discordChannels)
    .values({ id: thread.id, guildId: thread.guildId, parentId: thread.parentId, parentName: thread.parent?.name ?? null, name: thread.name, channelType: "GuildPublicThread", purpose: "unknown", isArchived: false, updatedAt: new Date() })
    .onConflictDoUpdate({ target: discordChannels.id, set: { name: thread.name, isArchived: false, updatedAt: new Date() } })
    .catch(console.error);

  // Join it
  if (!thread.archived && !thread.locked) {
    await thread.join().catch(console.error);
  }
});

client.on(Events.ThreadUpdate, async (_old, thread) => {
  if (!thread.archived && !thread.locked && !thread.joined) {
    await thread.join().catch(console.error);
  }
});

client.on(Events.GuildMemberUpdate, async (_oldMember, newMember) => {
  await upsertDiscordUser(newMember).catch((err) => console.error("[discord worker] member update failed", err));
});

client.on(Events.ChannelCreate, async (channel) => {
  if (!("guild" in channel) || channel.isDMBased() || channel.isThread()) return;
  await upsertChannel((channel as SyncableGuildChannel).guild, channel as SyncableGuildChannel).catch((err) => console.error("[discord worker] channel create failed", err));
  // Immediately load and join threads in this new channel
  if ("threads" in channel) {
    const active = await channel.threads.fetchActive().catch(() => null);
    for (const thread of active?.threads.values() ?? []) {
      if (!thread.archived && !thread.locked) await thread.join().catch(console.error);
    }
  }
});

client.on(Events.ChannelUpdate, async (_oldChannel, newChannel) => {
  if (!("guild" in newChannel) || newChannel.isDMBased() || newChannel.isThread()) return;
  await upsertChannel((newChannel as SyncableGuildChannel).guild, newChannel as SyncableGuildChannel).catch((err) => console.error("[discord worker] channel update failed", err));
});

process.on("SIGINT", () => {
  console.log("[discord worker] shutting down…");
  client.destroy();
  process.exit(0);
});

client.login(token).catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("disallowed intents")) {
    console.error("[discord worker] Disallowed intents — enable MessageContent in Discord Developer Portal → Bot → Privileged Gateway Intents.");
    process.exit(1);
  }
  console.error("[discord worker] login failed", error);
  process.exit(1);
});
