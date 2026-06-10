# Production deployment (Vercel + Neon + Discord)

This app is a **Next.js** project: deploy the repo to **Vercel** (or any host that runs `next build` / `next start` with Node). Budget admin, Discord interactions, and cron all run **in this same deployment**—there is no separate bot server unless you add one later.

---

## What you do vs what the repo already has

| Already in the repo | You do manually |
|---------------------|-----------------|
| `vercel.json` cron schedule for `/api/cron/budget-digest` | Create Vercel project, connect Git, paste env vars |
| `npm run build` / `npm start` | Create Neon (or other Postgres) DB; point `DATABASE_URL` at it |
| `npm run db:migrate` (Drizzle) | Run migrations **against production** when schema changes |
| `npm run discord:register` | Run after you change slash commands; needs bot token + app id + guild id |
| Auth + Discord route code | Discord Developer Portal: redirect URL, Interactions URL, OAuth scopes |

---

## 1. Push code

1. Commit and push to the branch Vercel will deploy (usually `main`).
2. Open [Vercel](https://vercel.com) → **Add New** → **Project** → import your Git repo.
3. Framework: **Next.js** (auto-detected). Run **Deploy** once with env vars still empty if you only want a smoke build—or add env vars first (recommended below).

---

## 2. Database (Neon)

1. Create a project/database at [Neon](https://neon.tech) (or any Postgres provider compatible with `@neondatabase/serverless`).
2. Copy the connection string → **`DATABASE_URL`** in Vercel **Environment Variables** (Production).
3. From your machine (with the **same** `DATABASE_URL` in `.env` or `.env.local` for safety, or using Neon’s SQL editor only for one-offs), run migrations against **production**:

   ```bash
   npm run db:migrate
   ```

   Use a production URL only when you intend to migrate prod. Do **not** point a local `.env.local` at prod unless you understand every script you run.

4. Optional: `npm run db:seed` is for **demo** data—usually **skip** on production unless you want that.

---

## 3. Vercel environment variables

In the Vercel project → **Settings** → **Environment Variables**, add at least these for **Production** (and Preview if you test previews with real Discord/DB).

| Name | Required | Notes |
|------|----------|--------|
| `DATABASE_URL` | Yes | Neon Postgres URL (`?sslmode=require` as Neon suggests). |
| `AUTH_SECRET` | Yes | Long random string (e.g. `openssl rand -base64 32`). Never commit it. |
| `AUTH_URL` | Yes | Your **canonical** public URL, e.g. `https://forestlygames.com` — **no trailing slash**. Used for OAuth and some Discord links; see also `PUBLIC_SITE_URL`. |
| `PUBLIC_SITE_URL` | Optional | Same idea as `AUTH_URL` if you want Discord/embeds to use a different public base; falls back to `AUTH_URL` in code. |
| `DISCORD_CLIENT_ID` | Yes (admin) | OAuth app client id. |
| `DISCORD_CLIENT_SECRET` | Yes (admin) | OAuth client secret. |
| `DISCORD_ADMIN_USER_IDS` | Yes (admin) | Comma-separated Discord user IDs allowed into `/admin`. |
| `DISCORD_PUBLIC_KEY` | Yes (slash / buttons) | Application **public key** (hex) for verifying `POST /api/discord/interactions`. |
| `DISCORD_BOT_TOKEN` | For `discord:register` + some flows | Bot token from the Portal. |
| `DISCORD_APPLICATION_ID` | For `discord:register` | Same as Application ID in Portal (often same as OAuth client id). |
| `DISCORD_GUILD_ID` | For `discord:register` | Your Discord server id (Developer Mode → Copy Server ID). |
| `DISCORD_DEV_LOG_CHANNEL_ID` | Yes for public bot output during development | All non-ephemeral bot messages are routed here and suppressed if missing. Development logs channel: `1306597648144531506`. |
| `DISCORD_CATCHUP_DAYS` | No | Local worker startup catch-up window; default `14`. |
| `DISCORD_CATCHUP_MESSAGE_LIMIT` | No | Local worker per-channel catch-up message limit; default `500`. |
| `DISCORD_WORKER_ENABLE_MEMBER_INTENT` | No | Set `true` only after enabling **Server Members Intent** in Discord Developer Portal. Needed for full member/role catch-up. Default `false`. |
| `DISCORD_WORKER_ENABLE_MESSAGE_CONTENT_INTENT` | No | Set `true` only after enabling **Message Content Intent** in Discord Developer Portal. Default `false`; message counts still work without reading content. |
| `CRON_SECRET` | Yes (secured cron) | Random string; Vercel Cron will send `Authorization: Bearer <CRON_SECRET>` to your digest route. |
| `DISCORD_WEBHOOK_URL` | Yes (digest) | Channel webhook URL for the daily digest. |
| `BUDGET_DIGEST_DAYS` | No | Default `7` if unset. |

**Preview deployments:** If you use real `DATABASE_URL` on Preview, previews hit **prod data**—avoid unless intentional. `AUTH_URL` fixed to production can make **Preview** OAuth callbacks wrong; for real admin tests on Preview you may need a second Vercel env or a staging domain—start with **Production only** until that’s sorted.

---

## 4. Discord Developer Portal (your clicks)

Use the **same** Discord application for OAuth (admin sign-in) and the bot / interactions.

1. **OAuth2 → Redirects**  
   Add (replace with your real domain):

   - `https://YOUR_DOMAIN/api/auth/callback/discord`

2. **OAuth2 → URL Generator** (for reference)  
   Scopes typically include `identify` (and whatever your NextAuth Discord provider expects—defaults usually work).

3. **General → Public Key**  
   Copy into **`DISCORD_PUBLIC_KEY`** on Vercel.

4. **General → Interactions Endpoint URL**  
   Set to:

   - `https://YOUR_DOMAIN/api/discord/interactions`

   Discord will **POST** verification payloads; deployment must be live and return valid responses.

5. **Bot**  
   Create/reset bot token → **`DISCORD_BOT_TOKEN`**. Invite bot to your guild with permissions your team needs (slash commands, etc., per Discord docs).

---

## 5. Register slash commands (after env is set locally or in CI)

Guild commands are registered by the script (not by deploying alone):

```bash
npm run discord:register
```

Requires **`DISCORD_BOT_TOKEN`**, **`DISCORD_APPLICATION_ID`**, **`DISCORD_GUILD_ID`** in `.env` / `.env.local` (see `scripts/load-env-for-cli` behavior in `AGENTS.md`).

Re-run whenever you change command definitions in `scripts/register-discord-commands.ts`.

---

## Local Discord worker

Studio ops ingestion is local-first. Run the worker when you want Discord Gateway listening and startup catch-up:

```bash
npm run discord:worker
```

It requires `DATABASE_URL`, `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, and `DISCORD_DEV_LOG_CHANNEL_ID`. If `DISCORD_DEV_LOG_CHANNEL_ID` is missing, public worker summaries and announcements are suppressed instead of posting elsewhere.

By default, the worker avoids privileged Gateway intents so it can boot while the Discord application is still being configured. For full reconciliation:

1. Open Discord Developer Portal → your app → Bot → Privileged Gateway Intents.
2. Enable **Server Members Intent**.
3. Optionally enable **Message Content Intent** if future detectors need to inspect message text, not just count activity.
4. Set:

```env
DISCORD_WORKER_ENABLE_MEMBER_INTENT=true
DISCORD_WORKER_ENABLE_MESSAGE_CONTENT_INTENT=true
```

Without member intent, member/role catch-up is skipped. Without message content intent, message counting still works but text-based detectors should not rely on content.

---

## 6. Cron (already wired)

[`vercel.json`](vercel.json) runs **`/api/cron/budget-digest`** daily at **14:00 UTC** (`0 14 * * *`).

- Set **`CRON_SECRET`** and **`DISCORD_WEBHOOK_URL`** on Vercel.
- Vercel sends `Authorization: Bearer <CRON_SECRET>`; the route checks that in [`src/app/api/cron/budget-digest/route.ts`](src/app/api/cron/budget-digest/route.ts).

To test manually:

```bash
curl -sS -H "Authorization: Bearer YOUR_CRON_SECRET" "https://YOUR_DOMAIN/api/cron/budget-digest"
```

---

## 7. After first successful deploy

1. Open `https://YOUR_DOMAIN/admin/sign-in` — Discord login should work for allowlisted IDs only.
2. In Discord, run a slash command that hits the API — confirms **Interactions URL** + **public key** + deployment.
3. Wait for cron or trigger digest with `curl` as above.
4. Optional: enable **Vercel Analytics** or monitoring as you prefer.

---

## 8. Ongoing workflow

| Change | Action |
|--------|--------|
| App code | Push → Vercel redeploys |
| DB schema | `npm run db:generate` locally, commit migration, then `npm run db:migrate` against prod when you deploy |
| Slash commands / descriptions | Edit `scripts/register-discord-commands.ts`, then `npm run discord:register` |
| New env var | Add in Vercel → Redeploy |

If anything fails (401 on cron, 401 Discord interactions, OAuth redirect mismatch), compare **exact URLs** (https, no trailing slash, correct path) with what’s set in Vercel and the Discord Portal.
