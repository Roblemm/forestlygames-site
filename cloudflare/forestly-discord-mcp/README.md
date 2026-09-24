# Forestly Discord MCP (Cloudflare)

This directory contains the OAuth-protected Forestly MCP Worker for Discord, Roblox and operational records.

The archive expansion preserves the four existing tools, adds optional approved `guildId` filters and `discord_archive_list_guilds`, and exposes hosted sync coverage/errors. `roblox_list_experiences` and `roblox_get_experience` reuse the existing Forestly watchlist and official public Roblox metadata. Omitted guild filters retain `DISCORD_GUILD_ID`; set `DISCORD_ARCHIVE_GUILD_IDS` only for explicitly approved guilds. This remains an owner-only integration, not per-user/channel authorization.

See [the architecture report](../../docs/forestly-ops-brain-architecture.md) and [rollout runbook](../../docs/forestly-archive-rollout.md). Ingestion runs on Vercel, triggered by the separate archive scheduler; it is not part of MCP request handling.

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

`MCP_SHARED_SECRET` is checked only on the OAuth approval page. `/mcp` requires an OAuth access token; the shared secret is not an MCP bearer token.

Set `MCP_OPS_READ_SECRET` and `MCP_OPS_WRITE_SECRET` in both this Worker and Vercel for the fixed operations bridge. The Roblox key stays on Vercel. Existing OAuth grants are not upgraded automatically: project writes require `mcp:write`, payment records `mcp:finance:write`, and Roblox roles `mcp:roblox:write`. All require the owner identity. Missing scope returns the standard OAuth permission-upgrade challenge.

See [the deployed operations tool reference](../../docs/forestly-ops-tools.md) for finance, analytics, role changes, evidence limits and validation.

## Current tools

The original archive tools remain compatible:

- `discord_archive_list_channels`
- `discord_archive_search`
- `discord_archive_timeline`
- `discord_archive_sync_status`

Additional tools cover guilds, experiences, resumable analytics, projects, expenses, commitments, payments and audited writes; see the operations reference above.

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

Runtime regression test: `node --test tests/workerd.test.mjs`. It runs real Workers fetch behavior with a mocked backend and no production credentials.

## Field contracts

See [MCP field contracts and website terminology](../../docs/forestly-mcp-field-contracts.md) for supported statuses/priorities, write prerequisites, null versus omission, dry-run defaults, pagination keys and deployment requirements. Use `forestly_capabilities` and the published tool schemas for discovery rather than inferring valid values from existing rows.

Video attachments can receive automatic cached context summaries via the existing scheduler. See [automatic video summary setup](../../docs/forestly-video-summaries.md). Search and timeline include available summaries; `discord_archive_video_summary_status` exposes processing state.
