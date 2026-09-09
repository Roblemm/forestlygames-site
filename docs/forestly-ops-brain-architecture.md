# Forestly Ops Brain: inventory and implementation boundary

Inspected 2026-09-09. Repository baseline: `77a5e0f`. Existing uncommitted finance/admin edits are outside this slice. Production reads were limited to aggregate archive/schema inventory and bot guild membership; no secrets or message bodies are included here.

## A–C. Current architecture, truth, and Windows dependencies

```mermaid
flowchart TD
  Discord -->|Gateway events| Windows[Windows Discord worker]
  Windows --> Neon[(Neon: archive and admin truth)]
  Windows --> Ollama[Optional local Ollama extraction]
  Discord -->|interactions| Vercel[Vercel Next.js APIs/admin]
  Vercel -->|REST writes| Discord
  Vercel <--> Neon
  Cron[Configured hourly Vercel cron: execution unverified] --> REST[message-archive.ts REST sync]
  REST -->|reads| Discord
  REST --> Neon
  ChatGPT --> OAuth[Cloudflare OAuth + OAUTH_KV]
  OAuth --> MCP[Cloudflare read-only MCP]
  MCP --> Neon
  LocalMCP[Local stdio MCP + Windows tunnel] --> Neon
  LocalMCP --> Roblox[Roblox Analytics Query API]
  Vercel --> Roblox
  Spring[Separate Spring Boot ops API] --> OpsDB[(Independent Flyway DB / default in-memory H2)]
```

The Cloudflare folder was absent only because local main was six commits behind origin. A fast-forward brought in those five files without touching the finance work. OAuth and the four deployed tool names are the compatibility boundary. Current authorization represents one shared owner identity, not individual Forestly roles. Do not grant other staff access to this credential.

Neon owns `projects`, `studios`, financial `commitments`, `payments`, `payment_initiations`, project/admin activity logs, Discord project links, memberships, agreements, onboarding, risks, and raw archive. Projects already have lead, priority, target deadline, actual release date, notes and status. Financial commitments are monetary obligations: do not repurpose them as conversational deliverables. Payment evidence should reference these records, not duplicate amounts as another ledger.

Live inventory: 83,679 archived messages, all in ForestlyTeams (`000000000000000000`), latest message timestamp 2026-09-08 01:31 UTC; 580 legacy archive checkpoints, latest successful checkpoint 2026-09-07 18:53 UTC. No `hosted_archive_sync` rows were present. This establishes absence of recorded hosted success, not proof of the Vercel account plan or deployment configuration.

Windows scheduled tasks exist for `ForestlyGames Discord Archive Worker` and `Forestly Discord Archive Tunnel`. Gateway event ingestion, local startup/backfill/ops extraction, the old stdio MCP, and its tunnel depend on Windows. Cloud MCP reads and Vercel interactions do not. `ai-extractor.ts` uses local Ollama and is not required for REST archival. Its `OLLAMA_URL` name differs from `.env.example`'s `OLLAMA_BASE_URL`; the message-content-intent example also does not reflect the worker's unconditional intent. Preserve the worker as fallback.

## D–E. Multi-guild and hosted ingestion

**Yes, hosted ingestion should primarily reuse `message-archive.ts`.** It already implements REST channel discovery, message mapping/upsert, storage guard, checkpoints, and the protected `/api/cron/discord-archive-sync` route. Its current limitations are fixed channel truncation (starves channels beyond the limit), no REST 429 retries, per-message writes, unbounded discovery relative to the 60-second route, only active-thread discovery, no recent edit refresh, and newest-only bootstrap without durable reverse backfill. Guild-level failures can escape without persisted status. Current MCP status omits hosted guild status.

Existing `discord_channels`, `discord_archived_messages`, `discord_archive_jobs`, and `discord_sync_state` already carry guild IDs. Discord snowflakes are globally unique, so message/channel primary keys need no destructive conversion. Use explicit `DISCORD_ARCHIVE_GUILD_IDS`, defaulting to `DISCORD_GUILD_ID`; never infer approval from bot membership. Ingestion and MCP must use the same approved set. Omitted MCP guild filters retain the original default guild, never silently broaden to every guild.

Membership was checked through Discord REST: main bot belongs only to ForestlyTeams; `APPLICATION_BOT_TOKEN` belongs only to ForestlyDevs Official Discord (`1456519652279586992`). The latter is configured as `APPLICATION_GUILD_ID`, but that alone is not archive approval. Route its approved ingestion to the applications token; do not require changing the working primary bot. Message content access and View Channel / Read Message History permissions must be checked per bot. Private threads remain limited to what the selected bot can access. Archive access remains owner-only, including agreement/management channels; inferred channel purpose is not authorization.

Recommended execution: keep the Node/Drizzle ingestion on Vercel. Add an independent, minimal Cloudflare scheduled relay to invoke the protected route with one HTTP request. It has no database, Discord token, OAuth changes, or ingestion loop. Enable one scheduler after deployment verification. Vercel Hobby only permits daily cron; the existing hourly expression cannot be assumed available. Cloudflare Free permits 50 external subrequests per invocation, making an entire guild scan inside the MCP a poor fit. Sources: [Vercel cron limits](https://vercel.com/docs/cron-jobs/usage-and-pricing), [Cloudflare limits](https://developers.cloudflare.com/workers/platform/limits/).

Use a durable lease, bounded pages/runtime, least-recently-attempted guild/channel selection, independent hosted checkpoints, and page writes before cursor advancement. Keep legacy Gateway checkpoints intact. Refresh recent messages and sweep older messages in bounded pages; preserve deleted rows and explicitly report that archive presence does not establish current Discord existence. Do not infer deletions from empty/forbidden responses. REST cannot recover messages deleted before observation. Thread discovery must paginate archived public and accessible private threads with durable cursors. Sources: [Discord messages](https://docs.discord.com/developers/resources/message), [Discord rate limits](https://docs.discord.com/developers/topics/rate-limits).

## F. Other backend

`forestlygames-ops-api` is Spring Boot 4 / Java 21 with games, append-only telemetry (`PLAYER_COUNT`, `REVENUE`, `BUG_REPORT`, `UPDATE_EVENT`), summary (counts/latest player count), and staff application intake/review. Flyway owns three independent tables. The checked-in GitHub workflow runs builds/tests, not deployment. No site runtime caller or configured ops API URL was found. Default storage is in-memory H2; local Compose offers PostgreSQL. These are implemented service capabilities, not evidence of a production telemetry feed. External hosting remains unverified.

Keep this repo independent and unchanged. Do not make it the source of project truth merely because it has a games table. Future real telemetry could be exposed through its API with explicit project/universe mappings. Its API-key filter currently bypasses authentication when the key is blank, which must be fixed before any public exposure. No need to introduce this service into archive ingestion.

## G. Roblox capability matrix

Existing `src/lib/roblox/acquisition.ts`, its seven-universe watchlist, authenticated admin API/UI, and local MCP acquisition tools already query the official Analytics Query API. The local MCP optionally reads a key from `Downloads/roblox_api.txt`; the environment inventory had no Roblox key. Universe mappings are code/browser-local, not persisted project links. No Studio snapshot pipeline exists.

| Need | Realistic source / status | First-slice decision |
|---|---|---|
| Experience identity / public visits / current players / timestamps | Official universe and public games APIs; fields depend on endpoint and scopes | Read-only metadata spike for configured watchlist |
| DAU, revenue, D1 retention, acquisition, engagement | Official Analytics Query API with `universe.analytics:read` per universe | Existing implementation proves route shape; use bounded raw series, preserve timestamps/status |
| Session time, home recommendations, sponsored-source performance | Official analytics metric/dimension catalog; existing acquisition module collects a subset | Validate metric and breakdown before adding tools |
| Monetization / product conversion / funnels | Official analytics metrics where instrumented and authorized | Do not equate Robux revenue with admin USD payments |
| Ad campaigns | Official ads-management API is experimental | Separate permissions and capability validation; not the first spike |
| Passes/products/prices, badges, icons | Official feature/domain endpoints with differing auth/scopes | Read-only follow-up; no blanket claim every configuration is exposed |
| Peak CCU | Supported metric if available, otherwise maxima of sampled CCU | Label sampled maxima honestly; not historical truth |
| Unsupported dashboard breakdown/export | Creator Dashboard/manual export when not in supported catalog | Do not scrape cookies or invent endpoints |
| Unsaved scripts, Studio warnings, TODOs, tagged objects | Future local Studio plugin snapshot | Read-only, explicit payload allowlist; no execution or write tools |
| Independent release readiness | QA/playtest evidence + operational checklist | Neither published timestamp nor a chat “done” claim proves readiness |

Roblox now documents the analytics API and its key scope, so it must not be dismissed as a private dashboard API. Sources: [analytics guide](https://create.roblox.com/docs/cloud/guides/analytics), [scope reference](https://create.roblox.com/docs/cloud/reference/scopes), [API domains](https://create.roblox.com/docs/cloud/reference/domains/apis), [universe API](https://create.roblox.com/docs/cloud/reference/features/universes).

## H. First implementation and schema direction

1. Harden/reuse archive persistence and add a bounded hosted coordinator with durable state in existing `discord_sync_state` (separate hosted scopes), guild allowlist and token routing. No schema migration required for this slice.
2. Preserve four Cloud MCP tools; add guild listing, optional approved guild filters, and hosted freshness/error visibility. Keep owner OAuth and no write tools.
3. Provide independent scheduled relay and rollout/runbook; verify replay/failure/pagination/authorization tests before enabling cloud ingestion. Retain Gateway fallback through an actual laptop-off observation period.
4. Add a bounded read-only Roblox proof through the existing MCP using official data and existing watchlist; do not build another LLM layer.

Later: add a canonical project-to-universe mapping; evidence-backed operational deliverables distinct from monetary commitments; QA/release evidence with verifier and timestamps. A Studio snapshot contract should include schemaVersion, projectId, universeId, placeId, capturedAt, pluginVersion, author identity, content hash, and bounded analysis/TODO/metadata arrays. Enforce authenticated project binding and payload limits; do not create all future tables now. Guild membership/display name and per-user ACLs can graduate to dedicated tables when multi-user authorization is implemented.

## I. Configuration / rollout prerequisites

- Explicit approval of additional guild IDs (requested separately); no approval inferred from elapsed time.
- Vercel project/plan and deployed secret availability need verification. Configure bot tokens, DATABASE_URL, CRON_SECRET only in secret stores, never Git/chat.
- Relay requires a fixed production HTTPS archive route URL and matching CRON_SECRET. GitHub deployment authorization is separate from local code permission.
- Roblox cloud credentials/scopes must be configured securely if choosing private analytics; public metadata needs no key.
- Final acceptance requires successful scheduled runs while Windows is offline; local tests cannot establish that condition.

## Implemented slice and validation outcome

Implemented locally: explicit shared guild allowlist/default compatibility; primary/application credential routing; bounded hosted coordinator using existing storage; durable lease, cooldowns and per-channel/archived-thread cursors; batch upserts with stale-edit protection; rotating guild/channel scheduling; error/freshness visibility; independent disabled-by-default Cloudflare scheduler; and two read-only Roblox watchlist/experience tools. No migration, production database write, deployment, Discord message, or secret change was performed. No second guild has been enabled.

Validation: archive/Roblox unit and PGlite integration tests, MCP JSON-RPC compatibility/authorization-filter tests, root and both Worker TypeScript checks, targeted lint, and both Wrangler dry-runs passed. Local workerd smoke test returned 401 for unauthenticated `/mcp`, 200 for health and OAuth discovery. The live read-only `roblox_get_experience` call through the local MCP handler returned Checkout Wars (`9848348280`), 12,848 visits and zero current players at 2026-09-09 21:33 UTC. This proves the implemented tool-to-Roblox path, not deployment to the existing ChatGPT connection.

Follow [the deployment runbook](forestly-archive-rollout.md). The remaining production gate is deployment/configuration and observed scheduled runs with Windows offline. Existing finance/admin modifications remain untouched and must not be accidentally included in this release.
