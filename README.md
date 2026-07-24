# ForestlyGames Website

ForestlyGames Website is the public web presence and internal operations dashboard for ForestlyGames, a Roblox game studio. The project combines a motion-forward studio site with private tools for tracking games, budgets, commitments, payments, open roles, Discord activity, and operational updates.

## What This Project Includes

- Public marketing pages for the studio, games, about, and contact routes
- Private Discord-authenticated admin dashboard under `/admin`
- Postgres-backed project, budget, commitment, payment, role, and activity records
- Discord slash command and interaction endpoint for studio operations
- Vercel cron endpoint for budget digest delivery
- Local Discord worker for Gateway-based channel, thread, activity, and ops-summary sync
- Local MCP server for Codex retrieval of the Discord message archive
- Drizzle migrations for the database schema

## Architecture

```text
Browser
  -> Next.js App Router
      -> Public marketing pages
      -> Admin dashboard
      -> Auth.js / Discord sign-in
      -> API routes for cron and Discord interactions
      -> Drizzle ORM
          -> Postgres

Local worker
  -> Discord Gateway
  -> Drizzle ORM
      -> Postgres
```

The public site and admin dashboard live in the same Next.js application. The admin area is protected by Discord OAuth and an allowlist of Discord user IDs. The local Discord worker is separate from the Vercel deployment because Gateway listening is a long-running process.

## Stack

- Next.js 16
- React 19
- TypeScript
- Tailwind CSS
- GSAP and ScrollTrigger
- Auth.js / NextAuth with Discord OAuth
- Drizzle ORM
- Neon-compatible PostgreSQL
- Discord.js
- Vercel Cron

## Local Development

Install dependencies:

```powershell
npm install
```

Create a local environment file:

```powershell
Copy-Item .env.example .env.local
```

Fill in the required values, then start the development server:

```powershell
npm run dev
```

Open:

```text
http://localhost:3000
```

## Useful Commands

| Task | Command |
| --- | --- |
| Start dev server | `npm run dev` |
| Start dev server with webpack fallback | `npm run dev:webpack` |
| Lint | `npm run lint` |
| Production build | `npm run build` |
| Generate Drizzle migration | `npm run db:generate` |
| Run migrations | `npm run db:migrate` |
| Push schema during development | `npm run db:push` |
| Seed demo data | `npm run db:seed` |
| Register Discord commands | `npm run discord:register` |
| Run local Discord worker | `npm run discord:worker` |

## Environment

The application reads secrets from `.env.local` during local development and from the hosting environment in production. Keep real values out of Git.

Use `.env.example` as the template for required variables. The most important groups are:

- `DATABASE_URL` for Postgres
- `AUTH_SECRET` and `AUTH_URL` for Auth.js
- Discord OAuth values for admin sign-in
- Discord application values for slash commands and interactions
- Cron and webhook values for budget digest delivery
- Optional worker settings for local Discord sync

## Database

Database schema changes are managed with Drizzle migrations in `drizzle/`.

Typical workflow:

```powershell
npm run db:generate
npm run db:migrate
```

Use production database URLs only when you intentionally want to migrate production.

## Discord Integration

The project has two Discord integration paths:

- `/api/discord/interactions` handles Discord HTTP interactions such as slash commands, buttons, and modals.
- `npm run discord:worker` starts the local Gateway worker for channel/thread sync, message activity, and stored ops briefings.
- `npm run discord:mcp` starts the local stdio MCP server for archived-message search, timelines, and sync status.
- `npm run discord:worker:install` installs the worker as a Windows sign-in task with automatic restart.

### Discord message archive

The local worker stores text messages, embeds, attachment metadata, authors, and timestamps for every guild channel and thread that the bot can read. The first durable backfill defaults to 150 days and resumes from channel checkpoints after any interruption. Message deletions in Discord do not remove already archived content.

Codex uses the local `forestly_discord_archive` MCP configuration to search text or retrieve complete timelines. The MCP service also reports sync/storage status and can queue or resume a backfill. It never exposes the archive through Vercel.

The worker is intentionally local-first for now. It should not be deployed to Vercel as a long-running process.

## Deployment

The site is designed for Vercel with a Neon-compatible Postgres database. See [DEPLOY.md](./DEPLOY.md) for production setup, environment variables, Discord application settings, migrations, slash command registration, and cron verification.

## Documentation

- [Deployment Guide](./DEPLOY.md)
- [Project Documentation](./docs/README.md)
- [Architecture Notes](./docs/ARCHITECTURE.md)
- [Repository Boundaries](./docs/REPOSITORY_BOUNDARIES.md)
- [Design System](./docs/DESIGN_SYSTEM.md)
- [Motion Spec](./docs/MOTION_SPEC.md)
- [UX Direction](./docs/UX_DIRECTION.md)
