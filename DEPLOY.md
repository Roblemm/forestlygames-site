# Production Deployment

## Website videos

The MP4 files explicitly allowlisted in `.gitignore` are compressed website copies
and must be committed: the homepage and game pages use their local public URLs.
Do not remove them from Git unless the corresponding URLs are migrated to a
working media host. Untracked files on a developer's computer are not available
to Vercel Git deployments.

Preserve full-quality originals outside the release checkout. To prepare these
copies in a separate checkout without existing video outputs, run
`node scripts/prepare-site-videos.mjs PATH_TO_ORIGINAL_CHECKOUT` with FFmpeg and
FFprobe installed. The script makes H.264/AAC MP4s up to 720p/30fps, moves metadata
to the beginning for progressive playback, and checks duration and output size.
It refuses to overwrite existing files. Check visual quality before release.

After deployment, check actual video playback and byte-range responses with
`Content-Type: video/mp4`; an HTTP 200 for the homepage alone is not sufficient.
Retained deployments include these files, so keep deployment history bounded.

This app is a Next.js project designed for Vercel, Neon-compatible PostgreSQL, Auth.js with Discord OAuth, Discord interactions, and Vercel Cron.

The Vercel deployment owns request/response web traffic:

- Public website routes.
- Admin dashboard routes.
- Auth callback routes.
- Discord HTTP interaction endpoint.
- Budget digest cron endpoint.
- Discord archive hourly sync endpoint.

The local Discord worker is not a Vercel process. Run it separately when Gateway listening, channel/thread sync, and ops-summary ingestion are needed.

## Deployment Responsibilities

| Already in the repo | Configure manually |
| --- | --- |
| `vercel.json` cron schedules for `/api/cron/budget-digest` and `/api/cron/discord-archive-sync` | Create Vercel project and set environment variables |
| `npm run build` / `npm start` | Create Postgres database and set `DATABASE_URL` |
| Drizzle migrations | Run migrations against the intended database |
| Discord interaction route | Configure Discord Developer Portal URLs and public key |
| Discord command registration script | Re-run registration after command changes |

## 1. Push Code

1. Commit and push to the branch Vercel deploys, usually `main`.
2. In Vercel, add a new project and import the Git repository.
3. Confirm the framework is detected as Next.js.
4. Add production environment variables before relying on the deployment.

## 2. Database

1. Create a PostgreSQL database with Neon or another compatible provider.
2. Set `DATABASE_URL` in Vercel environment variables.
3. Run migrations against the target database when schema changes are ready:

```bash
npm run db:migrate
```

Use a production database URL only when you intentionally want to migrate production.

`npm run db:seed` is for demo/local data. Do not run it against production unless that is intentional.

## 3. Vercel Environment Variables

Add these in Vercel project settings.

| Name | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string. |
| `AUTH_SECRET` | Yes | Long random Auth.js secret. Never commit it. |
| `AUTH_URL` | Yes | Canonical public URL, with no trailing slash. |
| `PUBLIC_SITE_URL` | Optional | Public base URL for links and embeds; falls back to `AUTH_URL`. |
| `DISCORD_CLIENT_ID` | Yes for admin | OAuth client ID. |
| `DISCORD_CLIENT_SECRET` | Yes for admin | OAuth client secret. |
| `DISCORD_ADMIN_USER_IDS` | Yes for admin | Comma-separated Discord user IDs allowed into `/admin`. |
| `DISCORD_PUBLIC_KEY` | Yes for interactions | Discord application public key for verifying interaction requests. |
| `DISCORD_BOT_TOKEN` | Commands and worker | Bot token from the Discord Developer Portal. |
| `DISCORD_APPLICATION_ID` | Commands | Discord application ID. |
| `DISCORD_GUILD_ID` | Commands and worker | Discord server ID. |
| `DISCORD_DEV_LOG_CHANNEL_ID` | Worker output | Channel for public worker summaries and announcements. |
| `DISCORD_CATCHUP_DAYS` | No | Local worker startup catch-up window. Default: `14`. |
| `DISCORD_CATCHUP_MESSAGE_LIMIT` | No | Local worker per-channel catch-up limit. Default: `500`. |
| `DISCORD_ARCHIVE_CRON_LOOKBACK_HOURS` | No | Hosted archive sync lookback for channels without a checkpoint. Default: `6`. |
| `DISCORD_ARCHIVE_CRON_MAX_CHANNELS` | No | Hosted archive sync channel cap per hourly run. Default: `250`. |
| `DISCORD_ARCHIVE_CRON_MAX_PAGES_PER_CHANNEL` | No | Hosted archive sync REST pages per channel per run. Default: `2`. |
| `DISCORD_ARCHIVE_CRON_CONCURRENCY` | No | Hosted archive sync channel concurrency. Default: `3`. |
| `DISCORD_WORKER_ENABLE_MEMBER_INTENT` | No | Set `true` only after enabling Server Members Intent. |
| `DISCORD_WORKER_ENABLE_MESSAGE_CONTENT_INTENT` | No | Set `true` only after enabling Message Content Intent. |
| `CRON_SECRET` | Yes for cron | Random string checked by the cron route. |
| `DISCORD_WEBHOOK_URL` | Yes for digest | Channel webhook URL for the daily digest. |
| `BUDGET_DIGEST_DAYS` | No | Default: `7`. |

Preview deployments can hit production data if they use the same `DATABASE_URL`. Keep preview environments separate unless intentional.

## 4. Discord Developer Portal

Use the same Discord application for OAuth, the bot, and interactions.

1. OAuth2 Redirects:

```text
https://YOUR_DOMAIN/api/auth/callback/discord
```

2. General information:

- Copy the public key into `DISCORD_PUBLIC_KEY`.
- Set the Interactions Endpoint URL:

```text
https://YOUR_DOMAIN/api/discord/interactions
```

3. Bot:

- Create or reset the bot token and store it as `DISCORD_BOT_TOKEN`.
- Invite the bot to the guild with the permissions required for the configured slash commands.

## 5. Register Slash Commands

Run this after environment values are available locally and whenever command definitions change:

```bash
npm run discord:register
```

Required local values:

- `DISCORD_BOT_TOKEN`
- `DISCORD_APPLICATION_ID`
- `DISCORD_GUILD_ID`

The command loads local environment values before registering commands.

## 6. Local Discord Worker

Run the worker when Discord Gateway listening and startup catch-up are needed:

```bash
npm run discord:worker
```

Required values:

- `DATABASE_URL`
- `DISCORD_BOT_TOKEN`
- `DISCORD_GUILD_ID`
- `DISCORD_DEV_LOG_CHANNEL_ID`

If `DISCORD_DEV_LOG_CHANNEL_ID` is missing, public worker summaries and announcements are suppressed instead of posting elsewhere.

For full reconciliation, enable the required privileged Gateway intents in the Discord Developer Portal and set:

```env
DISCORD_WORKER_ENABLE_MEMBER_INTENT=true
DISCORD_WORKER_ENABLE_MESSAGE_CONTENT_INTENT=true
```

Without member intent, member/role catch-up is skipped. Without message content intent, message counting can still work, but text-based detectors should not rely on message content.

## 7. Cron

`vercel.json` runs `/api/cron/discord-archive-sync` hourly and `/api/cron/budget-digest` daily at `14:00 UTC`.

Set these production values:

- `CRON_SECRET`
- `DISCORD_BOT_TOKEN`
- `DISCORD_GUILD_ID`
- `DISCORD_WEBHOOK_URL`

Vercel sends `Authorization: Bearer <CRON_SECRET>`, and the route verifies it.

Manual test:

```bash
curl -sS -H "Authorization: Bearer YOUR_CRON_SECRET" "https://YOUR_DOMAIN/api/cron/budget-digest"
```

Manual archive sync test:

```bash
curl -sS -H "Authorization: Bearer YOUR_CRON_SECRET" "https://YOUR_DOMAIN/api/cron/discord-archive-sync"
```

## 8. First Deployment Checks

1. Open `https://YOUR_DOMAIN/admin/sign-in` and confirm Discord login works for allowlisted users.
2. Run a Discord slash command that hits the interaction endpoint.
3. Trigger the cron route or wait for the scheduled digest.
4. Confirm the dashboard can read and write expected database records.

## 9. Ongoing Workflow

| Change | Action |
| --- | --- |
| App code | Push to the deployment branch and let Vercel redeploy. |
| Database schema | Generate and commit migrations, then migrate the target database. |
| Slash commands | Edit command definitions, deploy if needed, then run `npm run discord:register`. |
| New environment variable | Add it locally and in Vercel, then redeploy. |

If deployment fails, compare the exact URLs and environment values in Vercel, Discord Developer Portal, and `.env.local`.
