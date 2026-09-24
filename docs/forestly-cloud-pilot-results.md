# Cloud archive pilot — September 9, 2026

## Initial deployment

- Source branch: `codex/forestly-cloud-archive-pilot`, production code commit `d4c49ed`.
- Vercel production deployment: `dpl_FGVYCjQUbxp8LMqfvyf4TARpagc2`, aliased to `https://www.forestlygames.com`.
- Cloud MCP version: `068d7d41-9c51-43ea-b8a7-35193314c5b3`; original OAuth KV and secrets preserved.
- Scheduler version: `55e074d0-3386-436c-947b-c7dd48a8cd45`; every 30 minutes, enabled, expires `2026-09-10T22:29:15Z` (September 10, 6:29 PM Eastern).
- Dedicated Vercel `ARCHIVE_CRON_SECRET` is used by the scheduler's `CRON_SECRET`. Existing budget cron credential was not changed. Secret values are not recorded here.
- Local Gateway was not running. Its logon task `ForestlyGames Discord Archive Worker` was disabled for the pilot. Worker files and the separate archive tunnel task were retained.

## Observed checks

The GitHub-generated preview `forestlygames-site-1chyepdcu-jats-projects-9de42469.vercel.app` received the branch-specific credential and two-channel limit. A separate CLI preview did not receive those branch overrides and correctly rejected the pilot credential; it was not used for ingestion.

| Check | Result |
|---|---|
| Preview request without credential | HTTP 401 |
| Preview batch 1 | 2 channels, 16 upsert attempts, 8 newly stored messages, no errors |
| Preview batch 2 | Next 2 channels, 186 upsert attempts, 93 newly stored messages, no errors |
| Production bounded batch | HTTP 200; 31 channels, 3,066 upsert attempts, no errors; deferred at work deadline |
| Website home after deployment | HTTP 200 |
| Production sync without credential | HTTP 401 |
| Cloud MCP without OAuth | HTTP 401 with protected-resource discovery header |
| OAuth discovery endpoints | HTTP 200 |

Upsert attempts include repeated latest/history page reads; they are not counts of unique new rows. Message IDs remain the primary key. Local tests previously traversed 1,201 paginated messages without omissions or duplicates. Live hosted state advanced from 2 to 4 to 35 attempted channels.

At `2026-09-09T22:30:44Z`: 85,200 archived messages (83,679 before testing); PostgreSQL database size 67,305,472 bytes; 609 eligible known channels, 35 attempted by hosted ingestion. Latest message timestamp remained `2026-09-08T01:31:04.544Z`: these initial batches recovered older history and do not establish current freshness.

## Still to verify

- **Scheduled invocation now proven:** after fixing unsupported Workers `redirect: "error"`, the 00:00:43 UTC cron event completed successfully. Neon finished at 00:01:21 UTC with 1,626 additional unique messages, 37 channels scanned and no batch failures; the Gateway remained disabled. See the updated operations report for current deployment IDs.
- Observe full channel rotation, new messages and edited content with the Gateway stopped. Do not equate a successful batch with complete archive coverage.
- Invoke the newly deployed tools from the existing ChatGPT cloud connection to confirm OAuth session compatibility and live pagination. The connector available in this coding session exposes the older local tool surface, so its successful status read is not proof of the Cloudflare OAuth read path.
- Compare Neon CU-hours, storage/network growth and Cloudflare/Vercel execution usage over the 24-hour interval before choosing the permanent cadence. No full-day cost or near-real-time freshness claim has been made.

## Pilot end and rollback

Scheduler requests stop automatically after the expiry. The enabled flag is not automatically rewritten. Inspect results before extending the timestamp. To stop early, deploy scheduler configuration with `ARCHIVE_SCHEDULER_ENABLED=false`, preserving URL/expiry and stored secret.

Restore the Gateway login fallback if needed with `Enable-ScheduledTask -TaskName 'ForestlyGames Discord Archive Worker'`; it was enabled before this pilot. Starting that task resumes local ingestion, so record that time if doing so during measurement.

Prior MCP version for rollback: `288a7d5c-e6dc-4647-a516-c83f38be56c5`. Prior Vercel production URL: `forestlygames-site-8wpew3klr-jats-projects-9de42469.vercel.app`. No migrations or deletion of archive data were performed.

Latest measured archive: 87,891 messages, 71,352,320 database bytes, 105/609 hosted channels attempted at 2026-09-10 00:02 UTC. Remaining channels are still backfilling; newest archived message was September 8 18:19 UTC. The pilot expiry remains September 10 22:29:15 UTC.
