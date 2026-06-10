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

import { loadEnvForCli } from "./load-env-for-cli";
import { getDb } from "../src/db";
import {
  developerProjectMemberships,
  discordChannels,
  discordMessageActivityDaily,
  discordRoles,
  discordSyncState,
  discordUsers,
  projectDiscordLinks,
} from "../src/db/schema";
import { recordBotAuditAndLog } from "../src/lib/discord/public-bot-log";
import { hasAnyProjectDiscordLinks, runBasicOpsRiskDetectors } from "../src/lib/discord/ops-detectors";

loadEnvForCli();

const token = process.env.DISCORD_BOT_TOKEN;
const guildId = process.env.DISCORD_GUILD_ID;
const catchupDays = Number.parseInt(process.env.DISCORD_CATCHUP_DAYS ?? "14", 10);
const catchupMessageLimit = Number.parseInt(process.env.DISCORD_CATCHUP_MESSAGE_LIMIT ?? "500", 10);
const enableMemberIntent = process.env.DISCORD_WORKER_ENABLE_MEMBER_INTENT === "true";
const enableMessageContentIntent = process.env.DISCORD_WORKER_ENABLE_MESSAGE_CONTENT_INTENT === "true";

if (!token || !guildId) {
  console.error("Missing DISCORD_BOT_TOKEN or DISCORD_GUILD_ID");
  process.exit(1);
}

type CatchupSummary = {
  roles: number;
  channels: number;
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
      set: {
        guildId: guild.id,
        name: role.name,
        color: role.color,
        position: role.position,
        isManaged: role.managed,
        updatedAt: new Date(),
      },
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
      set: {
        guildId: guild.id,
        parentId,
        parentName,
        name: channel.name,
        channelType: discordChannelTypeName(channel.type),
        purpose: channelPurpose(channel),
        isArchived: false,
        updatedAt: new Date(),
      },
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
    console.warn(
      "[discord worker] member catch-up skipped. Set DISCORD_WORKER_ENABLE_MEMBER_INTENT=true after enabling Server Members Intent in the Discord Developer Portal.",
    );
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
        .values({
          discordUserId: member.user.id,
          projectId: link.projectId,
          roleId: link.accessRoleId,
          detectedSource: "role_catchup",
          isActive: true,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [developerProjectMemberships.discordUserId, developerProjectMemberships.projectId],
          set: {
            roleId: link.accessRoleId,
            detectedSource: "role_catchup",
            isActive: true,
            updatedAt: new Date(),
          },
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
    .values({
      id: message.author.id,
      username: message.author.username,
      globalName: message.author.globalName,
      avatar: message.author.avatar,
      isBot: message.author.bot,
      lastSeenAt: createdAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: discordUsers.id,
      set: {
        username: message.author.username,
        globalName: message.author.globalName,
        avatar: message.author.avatar,
        isBot: message.author.bot,
        isActive: true,
        lastSeenAt: createdAt,
        updatedAt: new Date(),
      },
    });

  await db
    .insert(discordMessageActivityDaily)
    .values({
      day,
      discordUserId: message.author.id,
      channelId: message.channel.id,
      projectId,
      messageCount: 1,
      firstMessageAt: createdAt,
      lastMessageAt: createdAt,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [
        discordMessageActivityDaily.day,
        discordMessageActivityDaily.discordUserId,
        discordMessageActivityDaily.channelId,
      ],
      set: {
        projectId,
        messageCount: sql`${discordMessageActivityDaily.messageCount} + 1`,
        lastMessageAt: createdAt,
        updatedAt: new Date(),
      },
    });

  if (projectId) {
    await db
      .insert(developerProjectMemberships)
      .values({
        discordUserId: message.author.id,
        projectId,
        detectedSource: "message_activity",
        lastActiveAt: createdAt,
        isActive: true,
        updatedAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [developerProjectMemberships.discordUserId, developerProjectMemberships.projectId],
        set: {
          detectedSource: "message_activity",
          lastActiveAt: createdAt,
          isActive: true,
          updatedAt: new Date(),
        },
      });
  }

  return true;
}

async function catchUpMessages(guild: Guild): Promise<number> {
  const links = await db
    .select({
      projectId: projectDiscordLinks.projectId,
      channelId: projectDiscordLinks.channelId,
    })
    .from(projectDiscordLinks)
    .where(and(eq(projectDiscordLinks.guildId, guild.id), sql`${projectDiscordLinks.channelId} is not null`));
  let imported = 0;
  const cutoff = Date.now() - Math.max(catchupDays, 1) * 24 * 60 * 60 * 1000;

  for (const link of links) {
    if (!link.channelId) continue;
    const channel = await guild.channels.fetch(link.channelId).catch(() => null);
    if (!channel?.isTextBased() || channel.isDMBased()) continue;

    let before: string | undefined;
    let channelImported = 0;
    let newestSnowflake: string | null = null;

    while (channelImported < catchupMessageLimit) {
      const batch = await channel.messages.fetch({ limit: Math.min(100, catchupMessageLimit - channelImported), before });
      if (batch.size === 0) break;

      for (const message of batch.values()) {
        if (message.createdTimestamp < cutoff) continue;
        const recorded = await recordMessageActivity(message, link.projectId);
        if (recorded) {
          imported += 1;
          channelImported += 1;
          if (!newestSnowflake || BigInt(message.id) > BigInt(newestSnowflake)) {
            newestSnowflake = message.id;
          }
        }
      }

      const oldest = batch.last();
      before = oldest?.id;
      if (!oldest || oldest.createdTimestamp < cutoff || batch.size < 100) break;
    }

    await upsertSyncState({
      key: `channel:${link.channelId}:messages`,
      guildId: guild.id,
      scope: "channel_messages",
      channelId: link.channelId,
      lastDiscordSnowflake: newestSnowflake,
      metadata: { imported: channelImported, catchupDays },
    });
  }

  return imported;
}

async function runStartupCatchup(guild: Guild): Promise<CatchupSummary> {
  const warnings: string[] = [];
  const hasLinks = await hasAnyProjectDiscordLinks();
  if (!hasLinks) {
    warnings.push("No project Discord links are configured yet; message catch-up and detectors are scaffolded only.");
  }

  const structure = await syncGuildStructure(guild);
  const memberSummary = await syncMembers(guild);
  const messages = hasLinks ? await catchUpMessages(guild) : 0;
  const risks = await runBasicOpsRiskDetectors({ activityLookbackDays: catchupDays });

  const summary = {
    roles: structure.roles,
    channels: structure.channels,
    members: memberSummary.members,
    membershipRows: memberSummary.membershipRows,
    messages,
    riskCreated: risks.created,
    riskUpdated: risks.updated,
    detectorSkipped: risks.skipped,
    warnings,
  };

  await upsertSyncState({
    key: `guild:${guild.id}:startup`,
    guildId: guild.id,
    scope: "guild_startup",
    metadata: summary,
  });

  return summary;
}

function summaryText(summary: CatchupSummary): string {
  const parts = [
    `synced ${summary.members} members`,
    `${summary.roles} roles`,
    `${summary.channels} channels`,
    `${summary.membershipRows} project memberships`,
    `${summary.messages} recent messages`,
    `${summary.riskCreated} risk events created`,
    `${summary.riskUpdated} risk events refreshed`,
  ];
  if (summary.detectorSkipped > 0) {
    parts.push("detectors waiting for project mappings");
  }
  if (summary.warnings.length > 0) {
    parts.push(summary.warnings.join(" "));
  }
  return parts.join("; ");
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMessages,
    ...(enableMemberIntent ? [GatewayIntentBits.GuildMembers] : []),
    ...(enableMessageContentIntent ? [GatewayIntentBits.MessageContent] : []),
  ],
  partials: [Partials.Channel],
});

client.once(Events.ClientReady, async () => {
  const guild = await client.guilds.fetch(guildId);
  console.log(`[discord worker] connected as ${client.user?.tag ?? client.user?.id}`);
  console.log(`[discord worker] catch-up window ${catchupDays} day(s), message limit ${catchupMessageLimit}/channel`);
  console.log(
    `[discord worker] intents: members=${enableMemberIntent ? "enabled" : "off"}, messageContent=${
      enableMessageContentIntent ? "enabled" : "off"
    }`,
  );

  try {
    const summary = await runStartupCatchup(guild);
    const text = summaryText(summary);
    console.log(`[discord worker] ${text}`);
    await recordBotAuditAndLog({
      stableKey: `worker-startup:${guild.id}:${new Date().toISOString().slice(0, 10)}`,
      eventType: "worker_startup",
      action: "startup_catchup",
      guildId: guild.id,
      summary: `Local Discord worker startup catch-up: ${text}`,
      metadata: summary,
      embed: {
        title: "Discord worker startup catch-up",
        description: text,
        color: summary.riskCreated > 0 ? 0xd4a254 : 0x5fca94,
        timestamp: new Date().toISOString(),
      },
    });
  } catch (error) {
    console.error("[discord worker] startup catch-up failed", error);
    await upsertSyncState({
      key: `guild:${guild.id}:startup`,
      guildId: guild.id,
      scope: "guild_startup",
      lastError: error instanceof Error ? error.message : String(error),
    });
  }
});

client.on(Events.MessageCreate, async (message) => {
  if (!message.guild || message.author.bot) return;
  const [link] = await db
    .select({ projectId: projectDiscordLinks.projectId })
    .from(projectDiscordLinks)
    .where(eq(projectDiscordLinks.channelId, message.channel.id))
    .limit(1);
  await recordMessageActivity(message, link?.projectId ?? null).catch((error) => {
    console.error("[discord worker] message activity failed", error);
  });
});

client.on(Events.GuildMemberUpdate, async (_oldMember, newMember) => {
  await upsertDiscordUser(newMember).catch((error) => {
    console.error("[discord worker] member update failed", error);
  });
});

client.on(Events.ChannelCreate, async (channel) => {
  if (!("guild" in channel) || channel.isDMBased() || channel.isThread()) return;
  const syncable = channel as SyncableGuildChannel;
  await upsertChannel(syncable.guild, syncable).catch((error) => {
    console.error("[discord worker] channel create failed", error);
  });
});

client.on(Events.ChannelUpdate, async (_oldChannel, newChannel) => {
  if (!("guild" in newChannel) || newChannel.isDMBased() || newChannel.isThread()) return;
  const syncable = newChannel as SyncableGuildChannel;
  await upsertChannel(syncable.guild, syncable).catch((error) => {
    console.error("[discord worker] channel update failed", error);
  });
});

process.on("SIGINT", () => {
  console.log("[discord worker] shutting down");
  client.destroy();
  process.exit(0);
});

client.login(token).catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("disallowed intents")) {
    console.error(
      [
        "[discord worker] Discord rejected one or more Gateway intents.",
        "",
        "The worker now runs without privileged intents by default. If this still appears, check your env:",
        "- Leave DISCORD_WORKER_ENABLE_MEMBER_INTENT unset/false unless Server Members Intent is enabled in the Discord Developer Portal.",
        "- Leave DISCORD_WORKER_ENABLE_MESSAGE_CONTENT_INTENT unset/false unless Message Content Intent is enabled in the Discord Developer Portal.",
        "",
        "Portal path: Discord Developer Portal -> your app -> Bot -> Privileged Gateway Intents.",
      ].join("\n"),
    );
    process.exit(1);
  }
  console.error("[discord worker] login failed", error);
  process.exit(1);
});
