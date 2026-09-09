# Forestly Discord MCP (Cloudflare)

This directory contains the hosted, read-only Forestly Discord Archive MCP Worker.

The archive expansion preserves the four existing tools, adds optional approved `guildId` filters and `discord_archive_list_guilds`, and exposes hosted sync coverage/errors. `roblox_list_experiences` and `roblox_get_experience` reuse the existing Forestly watchlist and official public Roblox metadata. Omitted guild filters retain `DISCORD_GUILD_ID`; set `DISCORD_ARCHIVE_GUILD_IDS` only for explicitly approved guilds. This remains an owner-only integration, not per-user/channel authorization.

See [the architecture report](../../docs/forestly-ops-brain-architecture.md) and [rollout runbook](../../docs/forestly-archive-rollout.md). Ingestion runs on Vercel, triggered by the separate archive scheduler; it is not part of MCP request handling.

## Purpose

It replaces the local stdio + Secure MCP Tunnel read path with a remote HTTP MCP endpoint:

```text
ChatGPT -> Cloudflare Worker -> Neon/Postgres
```

It does not replace the Forestly website on Vercel and does not currently replace the local Discord Gateway worker.

## Endpoints

- `GET /health` - basic health/configuration check.
- `/mcp` - MCP over Streamable HTTP.

## Required Cloudflare secrets / variables

Configure these in the Cloudflare Worker settings. Do not commit their values.

- `DATABASE_URL`
- `DISCORD_GUILD_ID`
- `MCP_SHARED_SECRET`

`MCP_SHARED_SECRET` is used as a bearer token for the MCP endpoint during the first deployment/testing phase.

## Current tools

The initial cloud version exposes a deliberately small read-only subset:

- `discord_archive_list_channels`
- `discord_archive_search`
- `discord_archive_timeline`
- `discord_archive_sync_status`

Once the remote path is verified, the remaining local MCP tools can be ported one by one.

## Cloudflare Git integration

When configuring the repository in Cloudflare Workers Builds:

- Project/Worker name: `forestly-discord-mcp`
- Root directory: `cloudflare/forestly-discord-mcp`
- Build command: leave blank
- Deploy command: `npx wrangler deploy`

## Local commands

```bash
npm install
npm run typecheck
npm run dev
```

Before deploying, set secrets with Wrangler or the Cloudflare dashboard rather than storing them in this repository.
