# AGENTS.md

## Cursor Cloud specific instructions

This is a **Next.js 16** site: public marketing pages are mostly static; the **private budget admin** (`/admin`), **Auth.js (Discord)**, **Postgres (Neon)**, **Discord Interactions** (`/api/discord/interactions`), and **cron digest** (`/api/cron/budget-digest`) are full-stack. Static marketing content remains in `src/data/`.

**First-time production setup:** see [`DEPLOY.md`](DEPLOY.md) (Vercel, Neon, Discord Portal, env vars, migrations, slash commands, cron).

### Quick reference

| Task | Command |
|------|---------|
| Install deps | `npm install` |
| Dev server | `npm run dev` (port 3000, Turbopack) |
| Dev server (webpack fallback) | `npm run dev:webpack` |
| Lint | `npm run lint` |
| Build | `next build` (set `AUTH_SECRET` and `DATABASE_URL` for typecheck/runtime imports if your CI runs a full build) |
| DB: generate migration | `npm run db:generate` |
| DB: migrate (needs `DATABASE_URL` in `.env` or `.env.local`) | `npm run db:migrate` |
| DB: push schema (dev) | `npm run db:push` |
| DB: seed demo data | `npm run db:seed` |
| Discord: register guild slash commands | `npm run discord:register` |

### Environment variables

| Variable | Purpose |
|----------|---------|
| `DATABASE_URL` | Neon Postgres connection string (required for admin, API routes, cron, Discord commands that touch DB). |
| `AUTH_SECRET` | NextAuth / Auth.js secret (required in production). |
| `AUTH_URL` | Public site URL (e.g. `https://your-domain.com`); use `http://localhost:3000` locally. |
| `DISCORD_CLIENT_ID` | Discord OAuth application client id. |
| `DISCORD_CLIENT_SECRET` | Discord OAuth client secret. |
| `DISCORD_ADMIN_USER_IDS` | Comma-separated Discord user snowflakes allowed to sign into `/admin` and run write slash commands. |
| `DISCORD_BOT_TOKEN` | Bot token (for registering commands; optional for interactions-only if you only use webhook for cron). |
| `DISCORD_APPLICATION_ID` | Application id (for `discord:register` script). |
| `DISCORD_PUBLIC_KEY` | Application public key (hex) for **ed25519** verification on `POST /api/discord/interactions`. |
| `DISCORD_GUILD_ID` | Guild id for guild-scoped slash command registration. |
| `CRON_SECRET` | Vercel Cron sends `Authorization: Bearer <CRON_SECRET>` to `/api/cron/budget-digest`. |
| `DISCORD_WEBHOOK_URL` | Incoming webhook URL for daily due-soon digest posts. |
| `BUDGET_DIGEST_DAYS` | Optional; default `7` for cron digest window. |
| `DISCORD_DEV_LOG_CHANNEL_ID` | Development-only public bot output channel. Required for non-ephemeral bot messages; if missing, public output is suppressed. Current dev logs channel: `1306597648144531506`. |
| `DISCORD_CATCHUP_DAYS` | Optional local worker startup catch-up window; default `14`. |
| `DISCORD_CATCHUP_MESSAGE_LIMIT` | Optional per-channel startup message scan limit for the local worker; default `500`. |

### Notes

- **`drizzle-kit` and `scripts/*.ts`** load **`.env` first, then `.env.local` (overrides)** so `DATABASE_URL` in `.env.local` works for `npm run db:migrate`, `db:push`, `db:seed`, and `discord:register`.
- **Auth secret:** this app expects **`AUTH_SECRET`** (NextAuth / Auth.js). If you ran a different `npx auth secret` that printed `BETTER_AUTH_SECRET`, either rename that value to `AUTH_SECRET` in `.env.local`, or generate one with `npx auth secret` from the **Auth.js / NextAuth** CLI your stack uses—or `openssl rand -base64 32`.
- The dev script uses Turbopack (`next dev`) for faster route compilation. Use `npm run dev:webpack` only if you hit a Turbopack-specific issue.
- There are no automated tests configured in this project (no test script in `package.json`).
- **Public pages**: `/`, `/games`, `/about`, `/contact` (under `src/app/(marketing)/`). **Admin**: `/admin` and subroutes; sign-in at `/admin/sign-in`.
- **Discord**: set the Interactions endpoint URL in the Discord Developer Portal to `https://<your-domain>/api/discord/interactions` (POST). Register commands with `npm run discord:register` after setting bot + app + guild env vars.
- **Local Discord worker**: run `npm run discord:worker` locally for Gateway listening and startup catch-up. It uses `DISCORD_BOT_TOKEN`, `DISCORD_GUILD_ID`, `DISCORD_DEV_LOG_CHANNEL_ID`, and optional catch-up env vars.
- **Vercel Cron**: `vercel.json` schedules `/api/cron/budget-digest` daily; requires `CRON_SECRET` and `DISCORD_WEBHOOK_URL` on the project.
- Animations use GSAP + ScrollTrigger for scroll-driven motion scenes (`src/components/motion/scenes/`).

### Skills

- `.cursor/skills/frontend-design.md` — Create distinctive, production-grade frontend interfaces with high design quality. Use when building or modifying web components, pages, or UI.
