import { existsSync } from "node:fs";
import { resolve } from "node:path";

import { config } from "dotenv";
import { and, desc, eq, gte, lt, sql } from "drizzle-orm";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import * as z from "zod/v4";

import { getDb } from "../src/db";
import { discordArchivedMessages } from "../src/db/schema";
import { archiveStatus, ensureArchiveJob } from "../src/server/discord/message-archive";

config({ path: resolve(process.cwd(), ".env"), quiet: true });
if (existsSync(resolve(process.cwd(), ".env.local"))) config({ path: resolve(process.cwd(), ".env.local"), override: true, quiet: true });

const guildId = process.env.DISCORD_GUILD_ID;
if (!guildId) throw new Error("DISCORD_GUILD_ID is required for the Discord archive MCP server.");

const server = new McpServer({ name: "forestly-discord-archive", version: "1.0.0" });
const text = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }] });

function dateOrUndefined(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error(`Invalid ISO date: ${value}`);
  return date;
}

server.registerTool(
  "discord_archive_search",
  {
    title: "Search Discord archive",
    description: "Search archived Discord text with optional channel, author, and time filters. Use this to find relevant messages before requesting a timeline.",
    inputSchema: {
      query: z.string().min(1).describe("Words or phrase to search for"),
      channelId: z.string().optional(),
      authorDiscordUserId: z.string().optional(),
      start: z.string().optional().describe("ISO timestamp, inclusive"),
      end: z.string().optional().describe("ISO timestamp, exclusive"),
      limit: z.number().int().min(1).max(100).default(30),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ query, channelId, authorDiscordUserId, start, end, limit }) => {
    const db = getDb();
    const startAt = dateOrUndefined(start);
    const endAt = dateOrUndefined(end);
    const conditions = [
      eq(discordArchivedMessages.guildId, guildId),
      sql`to_tsvector('simple', ${discordArchivedMessages.content}) @@ websearch_to_tsquery('simple', ${query})`,
      ...(channelId ? [eq(discordArchivedMessages.channelId, channelId)] : []),
      ...(authorDiscordUserId ? [eq(discordArchivedMessages.authorDiscordUserId, authorDiscordUserId)] : []),
      ...(startAt ? [gte(discordArchivedMessages.createdAt, startAt)] : []),
      ...(endAt ? [lt(discordArchivedMessages.createdAt, endAt)] : []),
    ];
    const rows = await db
      .select({
        id: discordArchivedMessages.id,
        channelId: discordArchivedMessages.channelId,
        parentChannelId: discordArchivedMessages.parentChannelId,
        authorDiscordUserId: discordArchivedMessages.authorDiscordUserId,
        authorUsername: discordArchivedMessages.authorUsername,
        authorDisplayName: discordArchivedMessages.authorDisplayName,
        content: discordArchivedMessages.content,
        createdAt: discordArchivedMessages.createdAt,
        editedAt: discordArchivedMessages.editedAt,
        referencedMessageId: discordArchivedMessages.referencedMessageId,
      })
      .from(discordArchivedMessages)
      .where(and(...conditions))
      .orderBy(desc(discordArchivedMessages.createdAt))
      .limit(limit);
    return text({ query, count: rows.length, messages: rows });
  },
);

server.registerTool(
  "discord_archive_timeline",
  {
    title: "Read Discord timeline",
    description: "Retrieve every archived message in a chronological time window. Use explicit ISO times or one of the standard presets.",
    inputSchema: {
      preset: z.enum(["12h", "24h", "20d", "30d", "60d", "90d", "150d"]).optional(),
      start: z.string().optional().describe("ISO timestamp, inclusive; required without preset"),
      end: z.string().optional().describe("ISO timestamp, exclusive; defaults to now"),
      channelId: z.string().optional(),
      authorDiscordUserId: z.string().optional(),
      limit: z.number().int().min(1).max(500).default(200),
    },
    annotations: { readOnlyHint: true },
  },
  async ({ preset, start, end, channelId, authorDiscordUserId, limit }) => {
    const presetMs: Record<string, number> = { "12h": 12 * 60 * 60 * 1000, "24h": 24 * 60 * 60 * 1000, "20d": 20 * 86400000, "30d": 30 * 86400000, "60d": 60 * 86400000, "90d": 90 * 86400000, "150d": 150 * 86400000 };
    const endAt = dateOrUndefined(end) ?? new Date();
    const startAt = dateOrUndefined(start) ?? (preset ? new Date(endAt.getTime() - presetMs[preset]) : undefined);
    if (!startAt) throw new Error("Provide start or preset.");
    const conditions = [
      eq(discordArchivedMessages.guildId, guildId),
      gte(discordArchivedMessages.createdAt, startAt),
      lt(discordArchivedMessages.createdAt, endAt),
      ...(channelId ? [eq(discordArchivedMessages.channelId, channelId)] : []),
      ...(authorDiscordUserId ? [eq(discordArchivedMessages.authorDiscordUserId, authorDiscordUserId)] : []),
    ];
    const rows = await getDb()
      .select({
        id: discordArchivedMessages.id,
        channelId: discordArchivedMessages.channelId,
        parentChannelId: discordArchivedMessages.parentChannelId,
        authorDiscordUserId: discordArchivedMessages.authorDiscordUserId,
        authorUsername: discordArchivedMessages.authorUsername,
        authorDisplayName: discordArchivedMessages.authorDisplayName,
        content: discordArchivedMessages.content,
        createdAt: discordArchivedMessages.createdAt,
        editedAt: discordArchivedMessages.editedAt,
        referencedMessageId: discordArchivedMessages.referencedMessageId,
      })
      .from(discordArchivedMessages)
      .where(and(...conditions))
      .orderBy(discordArchivedMessages.createdAt)
      .limit(limit);
    return text({ start: startAt.toISOString(), end: endAt.toISOString(), count: rows.length, limit, messages: rows });
  },
);

server.registerTool(
  "discord_archive_sync_status",
  {
    title: "Discord archive sync status",
    description: "Report the latest archive job, message range, and Neon storage guard usage.",
    inputSchema: {},
    annotations: { readOnlyHint: true },
  },
  async () => text(await archiveStatus(guildId)),
);

server.registerTool(
  "discord_archive_start_or_resume_sync",
  {
    title: "Start or resume Discord archive sync",
    description: "Queue a local Discord archive backfill. The continuously running worker will begin or resume it shortly.",
    inputSchema: {
      lookbackDays: z.number().int().min(1).max(150).default(150),
    },
    annotations: { readOnlyHint: false, destructiveHint: false },
  },
  async ({ lookbackDays }) => {
    const job = await ensureArchiveJob(guildId, lookbackDays, "codex-mcp", true);
    return text({ queued: true, job });
  },
);

async function main(): Promise<void> {
  await server.connect(new StdioServerTransport());
}

main().catch((error) => {
  console.error("Discord archive MCP failed to start", error);
  process.exit(1);
});
