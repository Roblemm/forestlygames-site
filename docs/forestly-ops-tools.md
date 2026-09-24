# Forestly operations MCP — September 9, 2026

## Live slice

Source branch `codex/forestly-ops-tools`. Vercel production deployment `dpl_6XbPrH9cx4rGx1tLLNbrb3drfdc1`; Cloudflare MCP version `612bc47a-0664-4c6d-bc71-f0574cfd98e8`. OAuth endpoint and existing archive tool names remain unchanged.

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
| `roblox_get_analytics_operation` | Resume an asynchronous analytics operation without starting it again |
| `roblox_get_group_member` | Find one member by Roblox user ID, including their complete roles list |
| `roblox_change_group_role` | Preview, assign or remove one role; preserves other roles and audits intent/outcome |
| `forestly_write_payment` | Create/correct a payment record using existing finance validation and atomic audit logs |
| `forestly_get_action_status` | Inspect an action UUID's audit entry and outcome |
| `forestly_update_project_state` | Audited update of projectLead, targetDeadline, lastUpdate and priority |

Financial results preserve decimal strings and currencies. Recorded and pending payments are distinct. Payments on cancelled commitments stay visible. The commitment arithmetic remainder does not automatically mean a cancelled/planned obligation is payable. No currency conversion or money transfer is inferred from these reads.

## Authorization and writes

Cloud MCP sends requests to the fixed Vercel `/api/mcp/ops` endpoint with separate read and write credentials. Vercel retains the Roblox key and database connection. No caller-provided URL, SQL statement or arbitrary table mutation is exposed.

Existing OAuth grants retain read capability. Payment records require `mcp:finance:write`; group role changes require `mcp:roblox:write`. Neither is implied by an existing project-write grant. All write scopes require the owner identity. Project writes require a new explicit `mcp:write` grant, the owner identity, and the write bridge credential. The approval page describes the expanded data and write scope. Missing write permission returns HTTP 403 with the MCP-standard `WWW-Authenticate: Bearer error="insufficient_scope"` challenge so compatible clients can request the exact additional scope. Client permission-upgrade behavior still needs verification in the actual ChatGPT connection. Refresh/reconnect the ChatGPT connection and explicitly authorize write access before expecting project changes to work; use `forestly_capabilities` to verify. A full live ChatGPT OAuth invocation of the new tools remains to be checked from that connection.

Project writes require an exact `updatedAt` from a recent read, an explanation, and a UUID request ID. Project mutation plus both existing audit-table inserts execute atomically. Identical retries reuse the stored result; a reused ID with different input is rejected. Stale project versions are rejected. A later cache invalidation failure can be retried using the same request ID. No production project was modified merely to test the feature.

## What was verified

- Existing archive protocol compatibility and pagination tests pass.
- Isolated PostgreSQL tests cover currencies, statuses, exclusive date bounds, payment pagination, idempotency, stale writes and atomic rollback on audit failure.
- Authorization tests reject old/read-only grants and read credentials on writes; an explicit owner write grant reaches only the fixed endpoint using the write credential.
- Roblox tests reject unapproved resources, invalid dates, unsafe poll paths and failed/empty analytics responses, and preserve upstream point statuses.
- Both TypeScript builds and the Vercel production build pass. A local workerd/Miniflare protocol probe also retrieved actual production expenses, analytics and public experience state through MCP handlers, verifying the Cloudflare fetch behavior rather than relying solely on Node tests.
- Live preview and production reads succeeded for projects, expenses, payments, commitments, group roles and memberships. Production returned 403 when the read bridge credential attempted a write.
- OAuth health returns 200; metadata advertises read/write scopes; unauthenticated MCP remains 401.

## Roblox reality and remaining work

The existing key returned 200 for roles/memberships in ForestlyGames (7027091), Moonlit Studio (581282578), Moonlit Brainrots (859637776), and FG Strikeout (196291309), identified through creators of the existing experience watchlist. These probes establish read access, not permission to change ranks.

Roblox's [official analytics guide](https://raw.githubusercontent.com/Roblox/creator-docs/main/content/en-us/cloud/guides/analytics/index.md) and [metric catalog](https://raw.githubusercontent.com/Roblox/creator-docs/main/content/en-us/cloud/guides/analytics/metrics.md) document engagement, retention, monetization and other aggregate metrics. The implemented selector covers 17 daily metrics, including DAU, session duration, D1/D7/D30 retention, revenue, paying users, acquisition counts and peak CCU. Peak CCU queries respect the shorter 28-day retention window. This is aggregated experience analytics, not identifiable player-level telemetry.

**Analytics verified:** the existing key returned an actual DAU data point for universe 10275046115 on 2026-08-20, locally and through preview/production Vercel. The earlier HTTP 500 failures no longer reproduced on the tested range; other queries returned long-running operations. The tool now returns `status: pending`, a validated operation path and retry interval. Poll with `roblox_get_analytics_operation`; do not start the same query repeatedly or treat empty series as zero. A production query also returned a revenue data point for My Brainrot House (7937442146), 2026-08-20. D1 retention for that same date still returned Roblox HTTP 500 after bounded retries. This verifies the tested successful metrics/ranges, not every metric and experience.

[Official group APIs](https://create.roblox.com/docs/cloud/reference/features/groups) now recommend assignRole/unassignRole instead of the deprecated membership PATCH. The tool defaults to preview, requires the exact full roles list from a recent read, excludes guest/owner roles, and uses an explicit user ID and group allowlist. Live production membership lookup and role preview passed. No real roles were changed, so the key's `group:write` permission and assignable hierarchy remain unverified. Roblox enforces both at execution. Studio execution and account ownership changes are not exposed.

Before a role write, the existing admin audit log stores the request and original member state. Identical retries return the existing state rather than executing again. Network timeouts or a failed final audit are **uncertain**, not rolled back: read the membership and action status before considering a new request. Roblox has no conditional roles-write transaction with Neon; a preflight cannot prevent a simultaneous external administrator's action.

Payment writes reuse `src/lib/budget/payment-mutations.ts` and `money.ts` from the existing local finance work, adding an MCP adapter that uses the existing admin audit log for request idempotency. No database migration or payment-request table is needed for the MCP path. The original dirty workspace and unrelated finance UI work remain untouched. Create requires a recent remaining balance; update requires the exact payment version. Currency, project/commitment ownership, positive amount, approval status, pending uniqueness, explained overpayment, and atomic before/after auditing are enforced. These are bookkeeping writes, **not money transfers**; deletion is not exposed. Production validation checked rejected/invalid writes, with successful mutations and rollback exercised only in isolated PostgreSQL tests.

A live Workers incompatibility was also fixed: Workers rejects `redirect: "error"`. Cloudflare-origin calls now use `manual` and explicitly refuse non-success/redirect responses without forwarding credentials. This affected the scheduler, MCP operations bridge, and public Roblox experience helper. Node-only protocol tests did not reveal that runtime difference; scheduler live execution now confirms Cloudflare-to-Vercel connectivity.

## History inspected

This conversation and targeted Discord searches informed the slice: July 11–13 messages about ranking people, August 10 onboarding funnel analytics, August 22 analytics access, and August 6 bot limitations. Examples: [ranking](https://discord.com/channels/000000000000000000/1519090485065552073/1525585466630602912), [funnel analytics](https://discord.com/channels/000000000000000000/1522760804456206427/1536337328635645972). This was targeted evidence review, not a claim to have read all Discord history or inaccessible ChatGPT conversations.

## Archive pilot remains a separate open check

Cloudflare invocation analytics revealed a 23:30 UTC `scriptThrewException`. An authenticated diagnostic trigger reproduced the unsupported redirect option and isolated the cause. After the fix, the same cloud job completed at 23:43:30 UTC, importing 1,065 additional unique messages (85,200 -> 86,265), with channel coverage 35 -> 68 of 609 and no recorded batch failures. This was a manually triggered **cloud** run, not yet proof of the next automatic cron. The 30-minute schedule and September 10 22:29:15 UTC pilot expiry remain. The local Gateway logon task stays disabled for the pilot. Restore instructions remain in `forestly-cloud-pilot-results.md`.

### Automatic run confirmed

The 00:00 UTC scheduled event actually fired at 2026-09-10 00:00:43 UTC (September 9, 8:00:43 PM Eastern). Wrangler tail reported the cron event as **Ok** and `{ state: 'complete', upstreamStatus: 200 }`. Neon completed the batch at 00:01:21 UTC with zero recorded failures, 37 channels scanned and 3,448 upsert attempts. Unique message count increased from 86,265 to 87,891 (+1,626); attempted channel coverage increased from 68 to 105 of 609. The Windows Gateway task remained disabled. The newest archived timestamp advanced to September 8 18:19 UTC, so full freshness coverage is still incomplete. One scheduled cloud run is proven; full rotation and the 24-hour free-tier assessment remain pilot checks.

Final implementation commits: `83c671a` (operations) and `37c486c` (scheduler); runtime regression and documentation commit `184aa1b`. Scheduler version `74191b7c-348e-446e-9914-65d2bf775185`. The Cloudflare GraphQL analytics view lagged behind live tail at the final check; the cron event in live tail and advancing Neon checkpoints provide the execution evidence.

### Explicit write authorization

Use `forestly_request_write_access` when the owner asks to enable project, payment-record and Roblox role writes. It makes no backend requests and changes no records. Tool descriptors advertise OAuth scopes through `_meta.securitySchemes` (the installed MCP SDK preserves this metadata). Missing permissions return a JSON-RPC tool error containing `_meta["mcp/www_authenticate"]`, with scope and error_description. This replaces the bare HTTP 403 that failed to provide ChatGPT's tool-level linking signal. Existing grants remain unchanged until consent; non-owner identities are denied without an upgrade prompt. After consent, run `forestly_capabilities` to verify the resulting grants. Refresh tool definitions before using this new tool. The actual ChatGPT consent UI still requires user-side verification.
