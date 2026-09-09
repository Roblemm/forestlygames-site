import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { neon } from "@neondatabase/serverless";
import * as z from "zod/v4";

type Env = {
  DATABASE_URL?: string;
  DISCORD_GUILD_ID?: string;
  MCP_SHARED_SECRET?: string;
};

function requireEnv(env: Env) {
  const databaseUrl = env.DATABASE_URL?.trim();
  const guildId = env.DISCORD_GUILD_ID?.trim();
  if (!databaseUrl) throw new Error("DATABASE_URL is not configured.");
  if (!guildId) throw new Error("DISCORD_GUILD_ID is not configured.");
  return { databaseUrl, guildId };
}

function textResult(value: unknown) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
    structuredContent: { data: value },
  };
}

function createForestlyServer(env: Env) {
  const { databaseUrl, guildId } = requireEnv(env);
  const sql = neon(databaseUrl);
  const server = new McpServer(
    { name: "forestly-discord-archive", version: "0.1.0-cloud" },
    {
      instructions:
        "Read-only ForestlyGames Discord archive tools. Use list_channels to resolve channel IDs before narrowing searches when the user has not supplied an exact channel.",
    },
  );

  server.registerTool(
    "discord_archive_list_channels",
    {
      title: "List Discord archive channels",
      description: "List archived Discord channel/thread metadata and message counts from Neon/Postgres. Read-only.",
      inputSchema: z.object({
        includeArchived: z.boolean().default(false),
        limit: z.number().int().min(1).max(500).default(200),
      }),
    },
    async ({ includeArchived, limit }) => {
      const rows = await sql`
        SELECT
          c.id,
          c.name,
          c.parent_id AS "parentId",
          c.parent_name AS "parentName",
          c.channel_type AS "channelType",
          c.is_archived AS "isArchived",
          COUNT(m.id)::int AS "messageCount",
          MAX(m.created_at) AS "latestMessageAt"
        FROM discord_channels AS c
        LEFT JOIN discord_archived_messages AS m
          ON m.guild_id = c.guild_id AND m.channel_id = c.id
        WHERE c.guild_id = ${guildId}
          AND (${includeArchived} OR c.is_archived = false)
        GROUP BY c.id, c.name, c.parent_id, c.parent_name, c.channel_type, c.is_archived
        ORDER BY MAX(m.created_at) DESC NULLS LAST, c.parent_name NULLS FIRST, c.name
        LIMIT ${limit}
      `;
      return textResult({ count: rows.length, channels: rows });
    },
  );

  server.registerTool(
    "discord_archive_search",
    {
      title: "Search Discord archive",
      description: "Full-text search raw archived Discord messages stored in Neon/Postgres. Read-only.",
      inputSchema: z.object({
        query: z.string().min(1),
        channelId: z.string().optional(),
        authorDiscordUserId: z.string().optional(),
        limit: z.number().int().min(1).max(200).default(100),
      }),
    },
    async ({ query, channelId, authorDiscordUserId, limit }) => {
      const rows = await sql`
        SELECT
          m.id,
          m.channel_id AS "channelId",
          c.name AS "channelName",
          c.parent_name AS "parentName",
          m.author_discord_user_id AS "authorDiscordUserId",
          m.author_username AS "authorUsername",
          m.author_display_name AS "authorDisplayName",
          m.content,
          m.created_at AS "createdAt",
          m.edited_at AS "editedAt",
          m.referenced_message_id AS "referencedMessageId",
          m.attachments,
          m.embeds,
          'https://discord.com/channels/' || m.guild_id || '/' || m.channel_id || '/' || m.id AS "messageUrl"
        FROM discord_archived_messages AS m
        LEFT JOIN discord_channels AS c ON c.id = m.channel_id
        WHERE m.guild_id = ${guildId}
          AND to_tsvector('simple', COALESCE(m.content, '')) @@ websearch_to_tsquery('simple', ${query})
          AND (${channelId ?? null}::text IS NULL OR m.channel_id = ${channelId ?? null})
          AND (${authorDiscordUserId ?? null}::text IS NULL OR m.author_discord_user_id = ${authorDiscordUserId ?? null})
        ORDER BY m.created_at DESC
        LIMIT ${limit}
      `;
      return textResult({ query, count: rows.length, messages: rows });
    },
  );

  server.registerTool(
    "discord_archive_timeline",
    {
      title: "Read Discord timeline",
      description: "Read raw archived Discord messages chronologically for a time range. Read-only.",
      inputSchema: z.object({
        start: z.string().datetime(),
        end: z.string().datetime().optional(),
        channelId: z.string().optional(),
        limit: z.number().int().min(1).max(500).default(200),
      }),
    },
    async ({ start, end, channelId, limit }) => {
      const startAt = new Date(start);
      const endAt = end ? new Date(end) : new Date();
      const rows = await sql`
        SELECT
          m.id,
          m.channel_id AS "channelId",
          c.name AS "channelName",
          c.parent_name AS "parentName",
          m.author_discord_user_id AS "authorDiscordUserId",
          m.author_username AS "authorUsername",
          m.author_display_name AS "authorDisplayName",
          m.content,
          m.created_at AS "createdAt",
          m.edited_at AS "editedAt",
          m.attachments,
          m.embeds,
          'https://discord.com/channels/' || m.guild_id || '/' || m.channel_id || '/' || m.id AS "messageUrl"
        FROM discord_archived_messages AS m
        LEFT JOIN discord_channels AS c ON c.id = m.channel_id
        WHERE m.guild_id = ${guildId}
          AND m.created_at >= ${startAt}
          AND m.created_at < ${endAt}
          AND (${channelId ?? null}::text IS NULL OR m.channel_id = ${channelId ?? null})
        ORDER BY m.created_at ASC
        LIMIT ${limit}
      `;
      return textResult({ start: startAt.toISOString(), end: endAt.toISOString(), count: rows.length, messages: rows });
    },
  );

  server.registerTool(
    "discord_archive_sync_status",
    {
      title: "Discord archive sync status",
      description: "Read archive freshness/checkpoint information from Neon/Postgres. Read-only.",
      inputSchema: z.object({
        limit: z.number().int().min(1).max(500).default(200),
      }),
    },
    async ({ limit }) => {
      const rows = await sql`
        SELECT
          key,
          scope,
          channel_id AS "channelId",
          last_discord_snowflake AS "lastDiscordSnowflake",
          last_successful_sync_at AS "lastSuccessfulSyncAt",
          last_error AS "lastError",
          metadata,
          updated_at AS "updatedAt"
        FROM discord_sync_state
        WHERE guild_id = ${guildId}
          AND (scope = 'archive_channel' OR key LIKE 'archive:%')
        ORDER BY updated_at DESC
        LIMIT ${limit}
      `;
      return textResult({ count: rows.length, checkpoints: rows });
    },
  );

  return server;
}

function json(value: unknown, status = 200) {
  return new Response(JSON.stringify(value, null, 2), {
    status,
    headers: { "content-type": "application/json; charset=utf-8" },
  });
}

function isAuthorized(request: Request, env: Env) {
  const secret = env.MCP_SHARED_SECRET?.trim();
  if (!secret) return false;
  return request.headers.get("authorization") === `Bearer ${secret}`;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname === "/health") {
      return json({
        ok: true,
        service: "forestly-discord-mcp",
        mcpPath: "/mcp",
        configured: Boolean(env.DATABASE_URL && env.DISCORD_GUILD_ID && env.MCP_SHARED_SECRET),
      });
    }

    if (url.pathname !== "/mcp") {
      return json({ error: "Not found", health: "/health", mcp: "/mcp" }, 404);
    }

    if (!env.MCP_SHARED_SECRET) {
      return json({ error: "MCP_SHARED_SECRET is not configured." }, 503);
    }

    if (!isAuthorized(request, env)) {
      return new Response("Unauthorized", {
        status: 401,
        headers: { "www-authenticate": 'Bearer realm="forestly-discord-mcp"' },
      });
    }

    try {
      requireEnv(env);
      const handler = createMcpHandler(() => createForestlyServer(env), {
        legacy: "stateless",
        responseMode: "auto",
      });
      return handler.fetch(request);
    } catch (error) {
      console.error("[forestly-discord-mcp] request failed", error);
      return json({ error: error instanceof Error ? error.message : String(error) }, 500);
    }
  },
};
