# Repository Boundaries

## Current Repository

`forestlygames-site` owns the ForestlyGames public website, private admin dashboard, Vercel API routes, Drizzle schema, and local Discord worker.

This repository is responsible for:

- Public studio pages and game showcase content.
- Admin UI under `/admin`.
- Auth.js / Discord OAuth sign-in for private admin access.
- Database schema and migrations for the current operations dashboard.
- Discord interaction endpoint for slash commands, buttons, and modals.
- Local Discord worker entrypoints and supporting server modules.
- Vercel cron route for the budget digest.

## Separate Ops API Repository

Backend-heavy live-ops work should live in a separate Java/Spring Boot repository named `forestlygames-ops-api`.

That repository is the better home for:

- Roblox game telemetry ingestion.
- Player, session, revenue, retention, and update analytics APIs.
- Discord application intake and review workflows when they become backend-heavy.
- Staff-facing REST APIs that may later serve more than one client.
- Durable background jobs that do not fit Vercel request/response routes.

## Integration Direction

The Next.js dashboard can call the Java ops API directly from server-side routes, server actions, or backend-only data loaders. The browser should not receive service credentials.

The Java service should expose clear REST endpoints and own its own database migrations. Shared concepts, such as game IDs or staff roles, should be synchronized through explicit API contracts rather than duplicated ad hoc.

## Why Keep Them Separate

Keeping the services separate preserves clean ownership:

- The site repo stays focused on presentation, admin UI, Vercel routes, and current Discord tooling.
- The ops API repo demonstrates a focused Java/Spring Boot backend with PostgreSQL, REST, tests, Docker, and deployment basics.
- Each repository can be explained and maintained without pretending every part belongs in one large application.

## Merge Criteria

Only merge the Java service into this repository if most of these become true:

- The Java code cannot run or be tested independently.
- The Next.js app and Java service must deploy as one unit.
- Data contracts are so tightly coupled that separate release cycles create more risk than clarity.
- The operational cost of two repos becomes higher than the architectural clarity they provide.

Until then, keep the split.
