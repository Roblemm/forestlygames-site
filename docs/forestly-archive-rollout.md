# Archive slice: validation and deployment runbook

## Local changes and compatibility

No production migration is needed. Existing archive rows, message IDs, Drizzle schema, Gateway checkpoints, and the four OAuth-protected tool names are preserved. The archive module keeps Gateway backfill and message mapping/storage, while `hosted-archive.ts` coordinates bounded REST batches. No Discord writes or LLM dependencies were added.

The new coordinator uses one 120-second lease in `discord_sync_state`, one guild per invocation (oldest attempted approved guild first), a 40-second work budget, up to 40 channels by default, and up to two catch-up pages plus one history page per channel. All Discord calls are sequential; 429 delays are persisted across invocations per bot credential slot. Network/5xx retries are bounded. Rows are batch-upserted before cursor advancement. The 400 MB database guard is checked before each run; allow storage headroom for a batch.

Hosted scopes:

| Scope | Meaning |
|---|---|
| `hosted_archive_sync` | Guild attempt/result, failures, deferred work, interrupted-running indicator |
| `hosted_archive_channel` | Independent catch-up/history cursors, last successful page/check, last error |
| `hosted_archive_discovery` | Guild name and last channel/active-thread discovery (15-minute cadence) |
| `hosted_archive_threads` | One paginated archived-thread parent/visibility task per run; oldest task rotates first |
| `hosted_archive_rate_limit` | Credential-slot cooldown after Discord 429 |
| `hosted_archive_lease` | Exclusive run owner and expiry |

Bootstrap reads the latest page immediately and fills 150 days of history in bounded reverse pages. Forward catch-up walks backward from a frozen head until the previous high-water mark, handling busy gaps across restarts. History sweeps repeat seven days after completion, refreshing older edits within that window. Latest-page edits refresh whenever catch-up reaches the head again. A very busy channel can have catch-up lag; inspect its pending cursor rather than equating a page write with complete freshness.

Deletes retain the original evidence. There is no authoritative deletion flag in this slice. Missing history permission can produce empty results; verify bot access during commissioning. Forbidden/deleted channels are recorded as errors, not treated as proof that all their messages were deleted. Messages deleted before either Gateway or REST observes them cannot be recovered. Edits outside the history window are not guaranteed to be refreshed. Attachment metadata/URLs are retained, not binary copies; Discord URLs can expire.

## Required configuration

Keep existing `DISCORD_GUILD_ID=850543329037123585` in Vercel and Cloudflare MCP. Leave `DISCORD_ARCHIVE_GUILD_IDS` unset to preserve that approved default. When the owner approves additional guilds, set the **same explicit comma-separated list** in both runtimes. Never use bot membership as the list. An explicitly blank list fails closed. Keep the default guild in the list for existing ChatGPT requests.

Vercel requires `DATABASE_URL`, `DISCORD_BOT_TOKEN`, and `ARCHIVE_CRON_SECRET` (falls back to `CRON_SECRET` when omitted). The dedicated archive credential leaves the budget cron secret unchanged. An approved `APPLICATION_GUILD_ID` uses `APPLICATION_BOT_TOKEN`. Additional guilds using the main bot require that bot to be installed with View Channel, Read Message History, and enabled Message Content access. Private thread discovery/read access depends on Discord membership and permissions; do not broaden bot permissions without checking channel confidentiality.

Optional Vercel limits: `DISCORD_ARCHIVE_CRON_MAX_CHANNELS` (default 40, maximum 100), `DISCORD_ARCHIVE_CRON_MAX_PAGES_PER_CHANNEL` (default 2, maximum 5), `DISCORD_ARCHIVE_STORAGE_GUARD_MB` (default 400). Old REST lookback-hour/concurrency settings are retired; the hosted coordinator is deliberately sequential and checkpointed.

MCP retains `DATABASE_URL`, `DISCORD_GUILD_ID`, `MCP_SHARED_SECRET`, and `OAUTH_KV`. No bot token is needed in the MCP. New public Roblox tools require no Roblox credential. Their seven-universe list reuses the existing acquisition watchlist, not a new project catalog.

The independent `cloudflare/forestly-archive-scheduler` Worker requires:

- `ARCHIVE_SYNC_URL`: fixed HTTPS production URL ending `/api/cron/discord-archive-sync`.
- `CRON_SECRET`: matching Vercel archive secret, stored through Cloudflare secret configuration.
- `ARCHIVE_SCHEDULER_ENABLED=true`: set only after validating the deployed route. Otherwise scheduled invocations do nothing.
- No expiration timestamp is required. `ARCHIVE_SCHEDULER_STOP_AT` is obsolete and ignored; use `ARCHIVE_SCHEDULER_ENABLED=false` to pause.

The scheduler defaults to a 30-minute continuous trigger and one external request per run, and remains disabled without the enable flag. Minute-level polling would keep the inspected Neon compute awake and exceed its free compute allowance even at minimum size. This conservative pilot is not a freshness guarantee: 580 channels at 40 per invocation require at least 15 runs (7.5 hours) for a rotation, potentially longer when time limits or backfill bind. Measure coverage and compute before choosing a production cadence; see `forestly-free-tier-assessment.md`. The relay has no public HTTP route, database access, bot credential, or OAuth configuration. It rejects redirects to avoid forwarding credentials elsewhere. Inspect scheduler logs for invocation failures and Neon for detailed ingestion state.

## Local checks

From the site root (Node 24 for the MCP test loader):

```powershell
npx tsx --test src/server/discord/archive-foundations.test.ts src/server/discord/hosted-archive.test.ts src/server/discord/message-archive.test.ts src/lib/roblox/experience-state.test.ts
npx tsx --test cloudflare/forestly-discord-mcp/tests/mcp.test.ts
npx tsc --noEmit
```

In each Cloudflare package, run `npm ci`, `npm run typecheck`, and `npx wrangler deploy --dry-run`. The package lockfiles make dependency resolution reproducible. Root TypeScript excludes the independent Cloudflare packages, which are checked separately using Worker types.

Tests execute production Drizzle/Neon queries against isolated PGlite, not production. They cover resumable history, duplicate replay, stale edits, busy gaps, lease recovery, retries, allowlists, and existing MCP protocol inputs. `FORESTLY_LIVE_ROBLOX_TEST=true` opts into an actual public Roblox read through the local MCP handler; default tests do not contact Roblox.

## Deployment sequence (not performed by this task)

1. Review only this archive/MCP slice separately from pre-existing finance/admin modifications. Do not push the entire dirty checkout as an archive release. No finance migration is part of this work.
2. Deploy the Vercel route and shared archive modules. Confirm production bot/config availability. Inspect the Vercel plan: the existing hourly archive cron requires a plan supporting subdaily schedules. This release removes the hourly archive cron for Hobby compatibility; the daily budget digest stays. Archive scheduling resumes only when the separate pilot relay is configured and enabled.
3. Invoke the protected route with server-side credentials and inspect its result plus `hosted_archive_sync`. Verify a subsequent run resumes cursors and does not add duplicates. Do not paste authorization headers into tickets or chat.
4. Deploy the MCP from its existing GitHub build path. Preserve the OAuth KV namespace and shared secret. Refresh ChatGPT's tool list; call the four original tools, `discord_archive_list_guilds`, and `roblox_get_experience` for Checkout Wars (`9848348280`).
5. Deploy the separate scheduler disabled, configure its URL/secret, then enable it. Choose one recurring archive scheduler; the lease handles accidental overlaps but duplicate scheduling wastes invocations.
6. Observe a full channel rotation and archived-thread discovery progress. Turn Windows off and confirm multiple scheduled runs advance guild/channel timestamps and ingest a known new message, then observe an edit. Verify the second guild only after explicit owner approval and token/permission checks.
7. Keep the Gateway worker and tunnel tasks available until this succeeds. Do not claim cloud ingestion is proven merely because a local test or dry-run passed.

## Rollback

Set `ARCHIVE_SCHEDULER_ENABLED=false` and restore the prior deployed code if needed. Leave archive data and hosted state intact. Gateway uses its original checkpoint namespace and remains the fallback. Do not drop tables or reset legacy cursors. A terminated hosted invocation releases itself through lease expiry.

## Remaining boundaries

The OAuth identity is still the shared Forestly owner. Multi-user/channel ACLs, write scopes, operational-state reconciliation, private Roblox analytics tools, and Studio snapshots remain follow-ups. Published/update timestamps and chat claims do not establish playtested release readiness.

### Active-first ingestion (September 9, 2026)

Hosted ingestion refreshes guild channel and active-thread metadata each invocation and stores Discord's `last_message_id` hints in the existing discovery checkpoint. No schema migration is needed. Resumable catch-up runs first, then changed heads (newest activity first), then quiet-channel checks due after 24 hours. Channels without a head hint retain fallback polling. A successful probe records the advertised head separately from the archived high-water mark: Discord can advertise a deleted message. Frozen catch-up also freezes this hint so messages arriving during pagination remain eligible next run.

Freshness work reserves six seconds of the existing 40-second runtime for independent history and archived-thread discovery. History has its own last-attempt ordering. The existing channel/page caps remain safety bounds, not equal polling allocations. The 30-minute schedule, lease, rate-limit checkpoints, archive retention, OAuth and database remain unchanged. Quiet reconciliation is best effort after 24 hours, not a guaranteed 24-hour SLA. Archived-thread discovery still rotates one page per run and full backfill remains gradual.

Run metadata exposes `freshnessQueued` and `historyChannelsScanned` in addition to existing counters. `imported` counts upsert attempts, not unique new messages. Six PostgreSQL-backed tests verify existing pagination/data preservation and the changed-head, quiet-channel and deleted-head scheduling behavior; TypeScript checks pass.

Production verification: deployed as `dpl_BHM8Kmn32mWdPKc1FHiHF1EQqKPx` to www.forestlygames.com. Authenticated Cloudflare `/run` returned 200 / complete; unauthenticated returned 401. At 2026-09-10T01:15:33Z the writer completed without failures: 40 freshness channels, 32 history channels, 4,234 upsert attempts. Unique archive count rose 87,891 → 89,591 and newest message advanced 2026-09-08T18:19:54Z → 2026-09-10T00:53:14Z. Real discovery supplied 375 head hints (368 non-null). Bootstrap still has older channels outstanding; this proves priority behavior, not complete backfill or a freshness SLA. Prior 00:30 and 01:00 UTC cron invocations failed before this deployment; the authenticated scheduler path succeeded after deployment. Subsequent automatic cadence still needs observation. The former pilot stop time was 2026-09-10T22:29:15Z; automatic expiration was removed on September 10 for continuous operation.
