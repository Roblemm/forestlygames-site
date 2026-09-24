import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

import { config } from "dotenv";
import { sql } from "drizzle-orm";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

import { getDb } from "../src/db";
import { getAcquisitionSnapshot } from "../src/lib/roblox/acquisition";
import { DEFAULT_ROBLOX_ACQUISITION_WATCHLIST } from "../src/lib/roblox/acquisition-watchlist";
import { archiveStatus } from "../src/server/discord/message-archive";
import { triggerDiscordAutomation } from "../src/app/api/discord/interactions/handler";

config({ path: resolve(process.cwd(), ".env"), quiet: true });
if (existsSync(resolve(process.cwd(), ".env.local"))) {
  config({ path: resolve(process.cwd(), ".env.local"), override: true, quiet: true });
}

const guildId = process.env.DISCORD_GUILD_ID;
if (!guildId) throw new Error("DISCORD_GUILD_ID is required for the Discord archive MCP server.");

function loadLocalRobloxAnalyticsKey(): boolean {
  if (process.env.ROBLOX_ANALYTICS_API_KEY?.trim()) return true;
  const downloadsDirectory = process.env.USERPROFILE ? resolve(process.env.USERPROFILE, "Downloads") : undefined;
  const keyPath = process.env.ROBLOX_ANALYTICS_API_KEY_FILE ?? (downloadsDirectory ? resolve(downloadsDirectory, "roblox_api.txt") : undefined);
  if (!keyPath || !existsSync(keyPath)) return false;
  const key = readFileSync(keyPath, "utf8").trim();
  if (!key) return false;
  process.env.ROBLOX_ANALYTICS_API_KEY = key;
  return true;
}

const robloxAnalyticsAvailable = loadLocalRobloxAnalyticsKey();

const server = new McpServer({ name: "forestly-discord-archive", version: "1.0.0" });
const outputEnvelope = {
  data: z.unknown().describe("Structured, read-only result data for this command. The same data is also included as formatted JSON text for clients that do not render structured MCP output."),
};
const response = (value: unknown) => ({
  content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
  structuredContent: { data: value },
});

server.registerTool(
  "discord_trigger_onboarding",
  {
    title: "Trigger Discord onboarding",
    description: "Start the real Forestly onboarding flow in a Discord channel by posting the same project-picker embed used by /onboard. This performs a Discord write and requires the MCP process to have the bot token and database access.",
    inputSchema: {
      channelId: z.string().min(1),
      actorId: z.string().min(1).describe("Discord user ID to attribute the trigger to; normally an owner."),
      personId: z.string().min(1).describe("Discord user ID of the person being onboarded."),
      personLabel: z.string().min(1).describe("Display name for the person being onboarded."),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  async ({ channelId, actorId, personId, personLabel }) => response(await triggerDiscordAutomation({ kind: "onboarding", channelId, actorId, personId, personLabel })),
);

server.registerTool(
  "discord_trigger_payment_initiation",
  {
    title: "Trigger Discord payment initiation",
    description: "Start the real Forestly payment-initiation flow in a Discord channel by posting its instructions and live status embeds. This performs a Discord/database write and requires the MCP process to have the bot token and database access.",
    inputSchema: {
      channelId: z.string().min(1),
      actorId: z.string().min(1).describe("Discord user ID to attribute the trigger to; normally an owner or manager."),
      commitmentId: z.string().min(1).describe("Commitment UUID or public code."),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  async ({ channelId, actorId, commitmentId }) => response(await triggerDiscordAutomation({ kind: "payment_initiation", channelId, actorId, commitmentId })),
);

const businessContext = {
  "Moonlit Studio": {
    focus: "Project delivery",
    summary: "The main project-production area. A game parent (for example madsat) is normally the container for build, management, progress-update, and testing-feedback threads. Read the relevant project threads together before drawing conclusions about that game, and use the resolved channel path/ID rather than assuming a project from an abbreviation alone.",
    useWhen: "Questions about a particular game's current work, decisions, progress, build feedback, or delivery risks.",
  },
  "Game Development": {
    focus: "Development operations",
    summary: "A broader game-development area containing management and development discussion that may not sit inside one Moonlit Studio project hub.",
    useWhen: "Questions about development work, management operations, or project context that is not clearly inside a single game hub.",
  },
  "Management Section": {
    focus: "Portfolio management",
    summary: "The operating layer across the active slate: daily-progress threads by game, PartnerStudio management, PM logs, weekly meetings, and ownership notes. This is a high-signal place for understanding what managers reported and how work is being run; use it alongside owner feedback when assessing whether reported progress reflects reality.",
    useWhen: "Questions about PM performance, execution quality, recurring delivery issues, or the overall state of active projects.",
  },
  Ownership: {
    focus: "Owner direction and decisions",
    summary: "Owner-level business direction, discussion, game statistics, and logs. The #discussion channel is especially important for owner conversations with Loddy and should be treated as high-priority context when it is relevant.",
    useWhen: "Questions about owner intent, company-level decisions, strategy, or decisions discussed with Loddy.",
  },
  Private: {
    focus: "Private management and people context",
    summary: "Mixed, active private threads. The create-private area includes program-manager, PM, manager, and person-specific threads. It can be highly useful for management context, but should only be searched when the question calls for it because it is private and not all threads are project-related.",
    useWhen: "Questions explicitly involving private management discussions, a named manager/person, or context not visible in the project-management areas.",
  },
  AGREEMENTS: {
    focus: "Contracts and terms",
    summary: "The terms channel is used as a container for agreement threads for individual people and roles, such as Crusty, Void, Pix, and UI designers. It is the source for contractual terms and staffing-agreement context, not the normal source for a project status update.",
    useWhen: "Questions about agreements, compensation/terms, staffing commitments, or a named person's contract.",
  },
} as const;

type DiscordRole = { id: string; name: string; position: number; managed: boolean; mentionable: boolean };
type DiscordGuildMember = {
  user: { id: string; username: string; global_name?: string | null; bot?: boolean };
  nick?: string | null;
  roles: string[];
};

let cachedGuildMembers: { expiresAt: number; members: DiscordGuildMember[] } | undefined;

function normalizedName(value: string): string {
  const compact = value.toLowerCase().replace(/[^a-z0-9]/g, "");
  return compact.endsWith("s") ? compact.slice(0, -1) : compact;
}

function roleMatches(roleName: string, query: string): boolean {
  const roleWords = roleName.toLowerCase().match(/[a-z0-9]+/g)?.map(normalizedName) ?? [];
  const queryWords = query.toLowerCase().match(/[a-z0-9]+/g)?.map(normalizedName) ?? [];
  return queryWords.length > 0 && queryWords.every((word) => roleWords.some((roleWord) => roleWord.includes(word)));
}

async function discordApi<T>(path: string): Promise<T> {
  const botToken = process.env.DISCORD_BOT_TOKEN;
  if (!botToken) throw new Error("DISCORD_BOT_TOKEN is required to resolve current Discord role members.");
  const result = await fetch(`https://discord.com/api/v10${path}`, {
    headers: { Authorization: `Bot ${botToken}` },
  });
  if (!result.ok) throw new Error(`Discord API request failed (${result.status}): ${await result.text()}`);
  return result.json() as Promise<T>;
}

async function getCurrentGuildMembers(): Promise<DiscordGuildMember[]> {
  if (cachedGuildMembers && cachedGuildMembers.expiresAt > Date.now()) return cachedGuildMembers.members;
  const members: DiscordGuildMember[] = [];
  let after: string | undefined;
  do {
    const suffix = after ? `?limit=1000&after=${encodeURIComponent(after)}` : "?limit=1000";
    const page = await discordApi<DiscordGuildMember[]>(`/guilds/${guildId}/members${suffix}`);
    members.push(...page);
    after = page.at(-1)?.user.id;
    if (page.length < 1000) break;
  } while (after);
  cachedGuildMembers = { members, expiresAt: Date.now() + 5 * 60_000 };
  return members;
}

function parseDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid ISO date: ${value}`);
  return date;
}

async function readMessages({
  start,
  end,
  channelId,
  channelIds,
  authorDiscordUserId,
  limit,
  query,
}: {
  start?: Date;
  end?: Date;
  channelId?: string;
  channelIds?: string[];
  authorDiscordUserId?: string;
  limit: number;
  query?: string;
}) {
  const selectedChannelIds = channelIds?.length ? channelIds : channelId ? [channelId] : [];
  const conditions = [
    sql`m.guild_id = ${guildId}`,
    ...(start ? [sql`m.created_at >= ${start}`] : []),
    ...(end ? [sql`m.created_at < ${end}`] : []),
    ...(selectedChannelIds.length ? [sql`m.channel_id IN (${sql.join(selectedChannelIds.map((id) => sql`${id}`), sql`, `)})`] : []),
    ...(authorDiscordUserId ? [sql`m.author_discord_user_id = ${authorDiscordUserId}`] : []),
    ...(query ? [sql`(to_tsvector('simple', m.content) @@ websearch_to_tsquery('simple', ${query}) OR jsonb_to_tsvector('simple', m.attachments, '["string"]'::jsonb) @@ websearch_to_tsquery('simple', ${query}))`] : []),
  ];
  const order = query ? sql`created_at DESC` : sql`created_at ASC`;
  const result = await getDb().execute(sql`
    WITH RECURSIVE channel_tree AS (
      SELECT id, parent_id, name, channel_type, parent_name, ARRAY[name]::text[] AS path
      FROM discord_channels
      WHERE guild_id = ${guildId} AND parent_id IS NULL
      UNION ALL
      SELECT child.id, child.parent_id, child.name, child.channel_type, child.parent_name, tree.path || child.name
      FROM discord_channels AS child
      JOIN channel_tree AS tree ON child.parent_id = tree.id
      WHERE child.guild_id = ${guildId}
    )
    SELECT m.id, m.channel_id AS "channelId", m.parent_channel_id AS "parentChannelId",
      tree.name AS "channelName", tree.parent_name AS "parentName", tree.channel_type AS "channelType",
      tree.path[1] AS "rootCategory", array_to_string(tree.path, ' → ') AS "channelPath",
      m.author_discord_user_id AS "authorDiscordUserId", m.author_username AS "authorUsername",
      m.author_display_name AS "authorDisplayName", m.content, m.created_at AS "createdAt",
      m.edited_at AS "editedAt", m.referenced_message_id AS "referencedMessageId",
      m.attachments, m.embeds,
      'https://discord.com/channels/' || m.guild_id || '/' || m.channel_id || '/' || m.id AS "messageUrl"
    FROM discord_archived_messages AS m
    LEFT JOIN channel_tree AS tree ON tree.id = m.channel_id
    WHERE ${sql.join(conditions, sql` AND `)}
    ORDER BY ${order}
    LIMIT ${limit}
  `);
  return result.rows;
}

server.registerTool(
  "discord_archive_timeline",
  {
    title: "Read Discord timeline",
    description: "Read archived Discord messages chronologically for a specific time range. This tool is read-only.",
    inputSchema: {
      start: z.string().describe("ISO timestamp, inclusive"),
      end: z.string().optional().describe("ISO timestamp, exclusive; defaults to now"),
      channelId: z.string().optional(),
      channelIds: z.array(z.string()).min(1).max(50).optional().describe("One or more channel or thread IDs; use context_map to resolve them"),
      authorDiscordUserId: z.string().optional(),
      limit: z.number().int().min(1).max(500).default(200),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async ({ start, end, channelId, channelIds, authorDiscordUserId, limit }) => {
    const startAt = parseDate(start)!;
    const endAt = parseDate(end) ?? new Date();
    const messages = await readMessages({ start: startAt, end: endAt, channelId, channelIds, authorDiscordUserId, limit });
    return response({ start: startAt.toISOString(), end: endAt.toISOString(), selectedChannelIds: channelIds ?? (channelId ? [channelId] : []), count: messages.length, messages });
  },
);

const contextScopes = {
  business: ["%Moonlit Studio%", "%Game Development%", "Management Section", "Ownership"],
  projects: ["%Moonlit Studio%", "%Game Development%"],
  ownership: ["Ownership"],
  private: ["Private"],
  agreements: ["AGREEMENTS"],
} as const;

server.registerTool(
  "discord_archive_context_map",
  {
    title: "Understand Discord structure",
    description: "Show the live, human-readable Discord category/channel/thread hierarchy before reading messages. Use the default business scope for project, management, and ownership context. Use private or agreements only when the question calls for those areas. This tool is read-only.",
    inputSchema: {
      scope: z.enum(["business", "projects", "ownership", "private", "agreements"]).default("business"),
      includeThreads: z.boolean().default(true),
      includeArchived: z.boolean().default(false),
      limit: z.number().int().min(1).max(500).default(200),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async ({ scope, includeThreads, includeArchived, limit }) => {
    const rootPatterns = contextScopes[scope];
    const rootCondition = sql.join(rootPatterns.map((pattern) => sql`root_name ILIKE ${pattern}`), sql` OR `);
    const result = await getDb().execute(sql`
      WITH RECURSIVE channel_tree AS (
        SELECT id, parent_id, name, channel_type, parent_name, purpose, is_archived,
          id AS root_id, name AS root_name, 0 AS depth, ARRAY[name]::text[] AS path
        FROM discord_channels
        WHERE guild_id = ${guildId} AND parent_id IS NULL
        UNION ALL
        SELECT child.id, child.parent_id, child.name, child.channel_type, child.parent_name, child.purpose,
          child.is_archived, tree.root_id, tree.root_name, tree.depth + 1, tree.path || child.name
        FROM discord_channels AS child
        JOIN channel_tree AS tree ON child.parent_id = tree.id
        WHERE child.guild_id = ${guildId}
      )
      SELECT tree.id, tree.name, tree.channel_type AS "channelType", tree.parent_id AS "parentId",
        tree.parent_name AS "parentName", tree.root_name AS "rootCategory", tree.depth,
        array_to_string(tree.path, ' → ') AS "channelPath", tree.purpose,
        tree.is_archived AS "isArchived", COUNT(m.id)::int AS "messageCount", MAX(m.created_at) AS "latestMessageAt"
      FROM channel_tree AS tree
      LEFT JOIN discord_archived_messages AS m ON m.channel_id = tree.id
      WHERE (${rootCondition})
        AND (${includeThreads} OR tree.channel_type NOT IN ('GuildPublicThread', 'GuildPrivateThread'))
        AND (${includeArchived} OR tree.is_archived = false)
      GROUP BY tree.id, tree.name, tree.channel_type, tree.parent_id, tree.parent_name, tree.root_name,
        tree.depth, tree.path, tree.purpose, tree.is_archived
      ORDER BY tree.root_name, tree.path
      LIMIT ${limit}
    `);
    return response({
      scope,
      context: Object.fromEntries(
        (scope === "business"
          ? ["Moonlit Studio", "Game Development", "Management Section", "Ownership"]
          : scope === "projects"
            ? ["Moonlit Studio", "Game Development"]
            : scope === "ownership"
              ? ["Ownership"]
              : scope === "private"
                ? ["Private"]
                : ["AGREEMENTS"]
        ).map((name) => [name, businessContext[name as keyof typeof businessContext]]),
      ),
      note: "IDs are included for tool use. Use channelPath and channelType to understand a parent channel versus a thread. Context descriptions are operating guidance, not a replacement for reading the messages.",
      count: result.rows.length,
      entries: result.rows,
    });
  },
);

server.registerTool(
  "discord_archive_role_members",
  {
    title: "Resolve Discord roles and current members",
    description: "Find Discord role IDs and the current members holding those roles. Use this when a user refers to a role such as Program Managers or Project Managers. Prefer supplying a role-name query; the member list is fetched live from Discord and is read-only.",
    inputSchema: {
      query: z.string().optional().describe("Role name to resolve; singular and plural forms both work, for example 'Program Managers'"),
      includeMembers: z.boolean().default(true).describe("Include current members for matching roles. Without a query, this defaults effectively to false to keep the overview concise."),
      includeBotMembers: z.boolean().default(false),
      limit: z.number().int().min(1).max(150).default(100),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async ({ query, includeMembers, includeBotMembers, limit }) => {
    const roles = await discordApi<DiscordRole[]>(`/guilds/${guildId}/roles`);
    const visibleRoles = roles
      .filter((role) => role.name !== "@everyone" && !/^[-━─\s]+$/.test(role.name))
      .filter((role) => !query || roleMatches(role.name, query))
      .sort((a, b) => b.position - a.position)
      .slice(0, limit);
    const shouldIncludeMembers = includeMembers && Boolean(query);
    const members = shouldIncludeMembers ? await getCurrentGuildMembers() : [];
    const roleResults = visibleRoles.map((role) => {
      const roleMembers = shouldIncludeMembers
        ? members
            .filter((member) => member.roles.includes(role.id) && (includeBotMembers || !member.user.bot))
            .map((member) => ({
              id: member.user.id,
              mention: `<@${member.user.id}>`,
              username: member.user.username,
              displayName: member.nick ?? member.user.global_name ?? member.user.username,
              isBot: Boolean(member.user.bot),
            }))
        : [];
      return {
        id: role.id,
        mention: `<@&${role.id}>`,
        name: role.name,
        position: role.position,
        managed: role.managed,
        mentionable: role.mentionable,
        memberCount: roleMembers.length,
        members: roleMembers,
      };
    });
    return response({
      query: query ?? null,
      membershipSource: shouldIncludeMembers ? "Live Discord guild membership (cached for five minutes inside this read-only server)." : "Role metadata only. Supply a query to include current members.",
      count: roleResults.length,
      roles: roleResults,
    });
  },
);

server.registerTool(
  "forestly_project_context",
  {
    title: "Read website project and budget context",
    description: "Resolve website project records before attributing Discord discussion to a project. Returns project IDs, studio/status/deadline/lead, live budget figures, notes, and explicit Discord channel/role links stored by the website. This tool is read-only.",
    inputSchema: {
      query: z.string().optional().describe("Optional project or studio name to match; omit for the active project overview"),
      includeArchived: z.boolean().default(false),
      limit: z.number().int().min(1).max(200).default(100),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async ({ query, includeArchived, limit }) => {
    const conditions = [
      ...(includeArchived ? [] : [sql`p.archived_at IS NULL`]),
      ...(query ? [sql`(p.name ILIKE ${`%${query}%`} OR s.name ILIKE ${`%${query}%`} OR s.slug ILIKE ${`%${query}%`})`] : []),
    ];
    const result = await getDb().execute(sql`
      WITH paid_by_project AS (
        SELECT c.project_id, COALESCE(SUM(pay.amount) FILTER (WHERE pay.status = 'Recorded'), 0)::numeric AS paid_usd
        FROM commitments AS c
        LEFT JOIN payments AS pay ON pay.commitment_id = c.id
        GROUP BY c.project_id
      ),
      active_commitments AS (
        SELECT project_id, COALESCE(SUM(amount) FILTER (WHERE status IN ('APPROVED', 'PLANNED')), 0)::numeric AS active_commitments_usd
        FROM commitments
        GROUP BY project_id
      ),
      discord_links AS (
        SELECT l.project_id,
          jsonb_agg(jsonb_build_object(
            'linkType', l.link_type,
            'source', l.source,
            'channelId', l.channel_id,
            'channelName', channel.name,
            'categoryId', l.category_id,
            'categoryName', category.name,
            'accessRoleId', l.access_role_id,
            'accessRoleName', role.name,
            'agreementThreadId', l.agreement_thread_id,
            'notes', l.notes
          ) ORDER BY l.created_at) AS links
        FROM project_discord_links AS l
        LEFT JOIN discord_channels AS channel ON channel.id = l.channel_id
        LEFT JOIN discord_channels AS category ON category.id = l.category_id
        LEFT JOIN discord_roles AS role ON role.id = l.access_role_id
        GROUP BY l.project_id
      )
      SELECT p.id, p.name, p.status, p.priority, p.start_date AS "startDate", p.target_deadline AS "targetDeadline",
        p.actual_release_date AS "actualReleaseDate", p.project_lead AS "projectLead", p.notes, p.internal_notes AS "internalNotes",
        p.last_update AS "lastUpdate", p.project_budget_amount AS "projectBudgetUsd", p.robux_budget_alloc AS "robuxBudget",
        p.usd_budget_sheet AS "usdBudgetSheet", p.budgets_total_usd_sheet AS "budgetsTotalUsdSheet",
        p.dashboard_spent_usd AS "dashboardSpentUsd", p.dashboard_total_usd AS "dashboardTotalUsd",
        p.dashboard_liab_30_usd AS "dashboardLiabilities30Usd", p.dashboard_liab_60_usd AS "dashboardLiabilities60Usd",
        p.budget_rule AS "budgetRule", p.studio_cap_reserve AS "studioCapReserveUsd", p.is_overhead AS "isOverhead",
        p.budget_source_sheet AS "budgetSourceSheet", p.archived_at AS "archivedAt", p.updated_at AS "updatedAt",
        s.id AS "studioId", s.name AS "studioName", s.slug AS "studioSlug",
        COALESCE(paid.paid_usd, 0)::numeric AS "recordedPaidUsd",
        COALESCE(active.active_commitments_usd, 0)::numeric AS "activeCommitmentsUsd",
        COALESCE(links.links, '[]'::jsonb) AS "discordLinks"
      FROM projects AS p
      JOIN studios AS s ON s.id = p.owning_studio_id
      LEFT JOIN paid_by_project AS paid ON paid.project_id = p.id
      LEFT JOIN active_commitments AS active ON active.project_id = p.id
      LEFT JOIN discord_links AS links ON links.project_id = p.id
      WHERE ${conditions.length ? sql.join(conditions, sql` AND `) : sql`true`}
      ORDER BY s.slug, p.name
      LIMIT ${limit}
    `);
    return response({
      query: query ?? null,
      note: "Website project records are authoritative for project IDs, budget fields, and explicit Discord links. Recorded paid and active commitments are separate figures; do not subtract one from the other without checking the underlying commitments.",
      count: result.rows.length,
      projects: result.rows,
    });
  },
);

server.registerTool(
  "forestly_roblox_acquisition",
  {
    title: "Read Roblox acquisition analytics",
    description: "Read a Roblox universe's acquisition snapshot: new-user plays and impressions, D1 retention, playtime, Sponsored Ads, and Home Recommendation. Supply a game name from the website acquisition watchlist or a Roblox universe ID. This tool is read-only.",
    inputSchema: {
      gameName: z.string().optional().describe("Game name from the website's acquisition watchlist, for example 'Mad ASMR Obby'"),
      universeId: z.string().min(1).optional().describe("Roblox universe ID, not a place ID. Use this for a game not yet on the website watchlist."),
      start: z.string().optional().describe("ISO date or timestamp; defaults to seven days before end"),
      end: z.string().optional().describe("ISO date or timestamp; defaults to now"),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async ({ gameName, universeId, start, end }) => {
    if (!robloxAnalyticsAvailable && !loadLocalRobloxAnalyticsKey()) {
      throw new Error("Roblox analytics key is not available locally. Set ROBLOX_ANALYTICS_API_KEY or keep the configured local key file available.");
    }
    const normalizedGameName = gameName?.trim().toLowerCase();
    const watchlistGame = normalizedGameName
      ? DEFAULT_ROBLOX_ACQUISITION_WATCHLIST.find((game) => game.name.toLowerCase() === normalizedGameName)
      : undefined;
    if (gameName && !watchlistGame && !universeId) {
      throw new Error(`No website acquisition watchlist mapping exists for '${gameName}'. Use forestly_roblox_acquisition_watchlist or supply its Roblox universe ID.`);
    }
    const resolvedUniverseId = universeId?.trim() || watchlistGame?.universeId;
    if (!resolvedUniverseId) throw new Error("Supply gameName or universeId.");
    const endAt = parseDate(end) ?? new Date();
    const startAt = parseDate(start) ?? new Date(endAt.getTime() - 7 * 24 * 60 * 60 * 1000);
    if (startAt >= endAt) throw new Error("start must be before end.");
    const snapshot = await getAcquisitionSnapshot(resolvedUniverseId, startAt.toISOString(), endAt.toISOString());
    return response({
      gameName: watchlistGame?.name ?? gameName ?? null,
      universeId: resolvedUniverseId,
      start: startAt.toISOString(),
      end: endAt.toISOString(),
      note: "This is live Roblox Analytics Query API data. Interpret it with the matching project only after the universe ID has been explicitly mapped to that project.",
      snapshot,
    });
  },
);

server.registerTool(
  "forestly_roblox_acquisition_watchlist",
  {
    title: "List website Roblox acquisition mappings",
    description: "List the game-to-universe mappings built into the website's acquisition comparison page. This is read-only. Browser-added watchlist entries are personal browser storage and are not available to the server.",
    inputSchema: {},
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async () => response({
    source: "Website acquisition comparison default watchlist",
    note: "These are the shared default mappings. Any games added through the browser UI are stored only in that browser until a persisted mapping feature is added.",
    count: DEFAULT_ROBLOX_ACQUISITION_WATCHLIST.length,
    games: DEFAULT_ROBLOX_ACQUISITION_WATCHLIST,
  }),
);

server.registerTool(
  "discord_archive_list_channels",
  {
    title: "List Discord channels",
    description: "Find Discord channel IDs and names. Call this before reading a timeline when a user refers to a project or channel by name. This tool is read-only.",
    inputSchema: {
      query: z.string().optional().describe("Optional channel, category, or project name to match"),
      includeArchived: z.boolean().default(false),
      limit: z.number().int().min(1).max(200).default(100),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async ({ query, includeArchived, limit }) => {
    const conditions = [
      sql`guild_id = ${guildId}`,
      ...(includeArchived ? [] : [sql`is_archived = false`]),
      ...(query ? [sql`(name ILIKE ${`%${query}%`} OR COALESCE(parent_name, '') ILIKE ${`%${query}%`})`] : []),
    ];
    const result = await getDb().execute(sql`
      SELECT id, name, parent_id AS "parentId", parent_name AS "parentName",
        channel_type AS "channelType", purpose, mapped_project_id AS "mappedProjectId", is_archived AS "isArchived"
      FROM discord_channels
      WHERE ${sql.join(conditions, sql` AND `)}
      ORDER BY parent_name NULLS FIRST, name
      LIMIT ${limit}
    `);
    return response({ query: query ?? null, count: result.rows.length, channels: result.rows });
  },
);

server.registerTool(
  "discord_archive_search",
  {
    title: "Search Discord archive",
    description: "Find relevant archived Discord messages by keywords and optional filters. This tool is read-only.",
    inputSchema: {
      query: z.string().min(1),
      start: z.string().optional().describe("ISO timestamp, inclusive"),
      end: z.string().optional().describe("ISO timestamp, exclusive"),
      channelId: z.string().optional(),
      authorDiscordUserId: z.string().optional(),
      limit: z.number().int().min(1).max(100).default(30),
    },
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async ({ query, start, end, channelId, authorDiscordUserId, limit }) => {
    const messages = await readMessages({
      query,
      start: parseDate(start),
      end: parseDate(end),
      channelId,
      authorDiscordUserId,
      limit,
    });
    return response({ query, count: messages.length, messages });
  },
);

server.registerTool(
  "discord_archive_sync_status",
  {
    title: "Check Discord archive freshness",
    description: "Report the newest archived message and the most recent archive job. Call this before relying on the archive for current-state decisions. This tool is read-only.",
    inputSchema: {},
    outputSchema: outputEnvelope,
    annotations: { readOnlyHint: true },
  },
  async () => {
    const status = await archiveStatus(guildId);
    const newest = typeof status.newestMessageAt === "string" ? new Date(status.newestMessageAt) : undefined;
    const ageMinutes = newest && !Number.isNaN(newest.getTime()) ? Math.max(0, Math.round((Date.now() - newest.getTime()) / 60_000)) : null;
    return response({
      ...status,
      checkedAt: new Date().toISOString(),
      archiveAgeMinutes: ageMinutes,
      note: "Use the newest message time and archive age to decide whether the archive is current enough for a real-time conclusion.",
    });
  },
);

server.connect(new StdioServerTransport()).catch((error) => {
  console.error("Discord archive MCP failed to start", error);
  process.exit(1);
});
