# Forestly Discord MCP (Cloudflare)

This directory contains the hosted, read-only Forestly Discord Archive MCP Worker.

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
