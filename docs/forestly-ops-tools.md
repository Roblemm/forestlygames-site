# Forestly operations MCP — September 9, 2026

## Live slice

Source branch `codex/forestly-ops-tools`, implementation commit `05ba34e`. Vercel production deployment `dpl_5N1Bd4MkmPxDGxJKdxEoLcfu2JwG`; Cloudflare MCP version `42f57955-1444-427e-bf87-2841030685d8`. OAuth endpoint and existing archive tool names remain unchanged.

| Tool | Backing source / behavior |
|---|---|
| `forestly_capabilities` | Supported metrics/groups and the current grant's project-write permission |
| `forestly_list_projects` | Neon projects joined to studios; owners, deadlines, notes, update token |
| `forestly_get_expenses` | Payment totals grouped by project, currency, payment status and commitment status |
| `forestly_list_payments` | Paginated payment evidence, recipient, reference, native amount and status |
| `forestly_list_commitments` | Paginated commitments with recorded/pending payment totals and arithmetic remainder |
| `roblox_get_analytics` | Official daily metrics, one watchlisted universe, at most 90 days, five-minute successful-response cache |
| `roblox_list_group_roles` | Official Open Cloud group roles, with upstream pagination |
| `roblox_list_group_members` | Official Open Cloud memberships, with upstream pagination |
| `forestly_update_project_state` | Audited update of projectLead, targetDeadline, lastUpdate and priority |

Financial results preserve decimal strings and currencies. Recorded and pending payments are distinct. Payments on cancelled commitments stay visible. The commitment arithmetic remainder does not automatically mean a cancelled/planned obligation is payable. No currency conversion or money transfer is inferred from these reads.

## Authorization and writes

Cloud MCP sends requests to the fixed Vercel `/api/mcp/ops` endpoint with separate read and write credentials. Vercel retains the Roblox key and database connection. No caller-provided URL, SQL statement or arbitrary table mutation is exposed.

Existing OAuth grants retain read capability. Project writes require a new explicit `mcp:write` grant, the owner identity, and the write bridge credential. The approval page describes the expanded data and write scope. Refresh/reconnect the ChatGPT connection and explicitly authorize write access before expecting project changes to work; use `forestly_capabilities` to verify. A full live ChatGPT OAuth invocation of the new tools remains to be checked from that connection.

Project writes require an exact `updatedAt` from a recent read, an explanation, and a UUID request ID. Project mutation plus both existing audit-table inserts execute atomically. Identical retries reuse the stored result; a reused ID with different input is rejected. Stale project versions are rejected. A later cache invalidation failure can be retried using the same request ID. No production project was modified merely to test the feature.

## What was verified

- Existing archive protocol compatibility and pagination tests pass.
- Isolated PostgreSQL tests cover currencies, statuses, exclusive date bounds, payment pagination, idempotency, stale writes and atomic rollback on audit failure.
- Authorization tests reject old/read-only grants and read credentials on writes; an explicit owner write grant reaches only the fixed endpoint using the write credential.
- Roblox tests reject unapproved resources, invalid dates, unsafe poll paths and failed/empty analytics responses, and preserve upstream point statuses.
- Both TypeScript builds and the Vercel production build pass.
- Live preview and production reads succeeded for projects, expenses, payments, commitments, group roles and memberships. Production returned 403 when the read bridge credential attempted a write.
- OAuth health returns 200; metadata advertises read/write scopes; unauthenticated MCP remains 401.

## Roblox reality and remaining work

The existing key returned 200 for roles/memberships in ForestlyGames (7027091), Moonlit Studio (581282578), Moonlit Brainrots (859637776), and FG Strikeout (196291309), identified through creators of the existing experience watchlist. These probes establish read access, not permission to change ranks.

Roblox's [official analytics guide](https://raw.githubusercontent.com/Roblox/creator-docs/main/content/en-us/cloud/guides/analytics/index.md) and [metric catalog](https://raw.githubusercontent.com/Roblox/creator-docs/main/content/en-us/cloud/guides/analytics/metrics.md) document engagement, retention, monetization and other aggregate metrics. The implemented selector covers 17 daily metrics, including DAU, session duration, D1/D7/D30 retention, revenue, paying users, acquisition counts and peak CCU. Peak CCU queries respect the shorter 28-day retention window. This is aggregated experience analytics, not identifiable player-level telemetry.

**Analytics is wired but not verified working:** actual acquisition and DAU requests for Checkout Wars returned HTTP 500/code 2000 from Roblox, locally and from Vercel. The pre-existing acquisition tool also failed. Scope/configuration or an upstream failure still needs diagnosis; no zeros or fabricated results are substituted.

[Official group APIs](https://create.roblox.com/docs/cloud/reference/features/groups) support membership/role changes. Group write scopes and assignable role policy have not been verified or enabled. The user clarification about ranking targets remains outstanding. No rank changes occurred.

Payment-amount mutation tools are not included. The original workspace has separate uncommitted finance-integrity changes; those were preserved, not silently deployed or duplicated. A payment-write slice should integrate those business rules, locking/approval semantics and audit requirements before enabling financial record mutations.

## History inspected

This conversation and targeted Discord searches informed the slice: July 11–13 messages about ranking people, August 10 onboarding funnel analytics, August 22 analytics access, and August 6 bot limitations. Examples: [ranking](https://discord.com/channels/000000000000000000/1519090485065552073/1525585466630602912), [funnel analytics](https://discord.com/channels/000000000000000000/1522760804456206427/1536337328635645972). This was targeted evidence review, not a claim to have read all Discord history or inaccessible ChatGPT conversations.

## Archive pilot remains a separate open check

At 23:05 UTC, hosted state still reflected the manual 22:28 batch (35/609 channels attempted). Cloudflare's API confirmed the 30-minute cron exists and the enabled/expiry settings were previously verified, but automatic ingestion had not advanced. Do not call laptop-independent freshness proven. The local worker logon task remains disabled for the pilot; its restore command is in `forestly-cloud-pilot-results.md`.
