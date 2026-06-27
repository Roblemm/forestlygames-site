# PROJECT BRIEF

## Project Name

ForestlyGames Website and Operations Dashboard

## Project Type

Production website and private operations dashboard for a Roblox game studio.

## Purpose

This project presents ForestlyGames publicly while supporting the studio's internal operating work. It combines a polished studio website with authenticated admin tools for project tracking, budgets, commitments, payments, roles, activity, Discord workflows, and operational summaries.

The public surface should make ForestlyGames feel credible, modern, game-native, and high-standard. The private surface should help the studio run day-to-day work without leaking internal data into the public site.

## Product Surfaces

### Public Website

- Home, games, about, and contact pages.
- Game showcase content and media.
- Studio identity, credibility, and collaboration pathways.
- Motion-forward presentation with strong mobile readability.

### Admin Dashboard

- Discord-authenticated access under `/admin`.
- Project, budget, commitment, payment, role, resource, account, analytics, and activity views.
- Operational UI for tracking active and planned games.
- Internal-only surfaces protected by authentication and an allowlist.

### Discord Integrations

- HTTP interaction endpoint for slash commands, buttons, and modals.
- Local Gateway worker for Discord sync, thread handling, activity extraction, and ops summaries.
- Budget digest cron endpoint for scheduled updates.

## Target Audiences

### Players and Public Visitors

They should quickly understand what ForestlyGames makes, what looks fun, and why the studio is worth following.

### Collaborators and Contributors

They should see a serious creative environment with clear standards, shipped work, and a strong game-development identity.

### Partners and Business Contacts

They should see professionalism, execution quality, and a studio that can present its work clearly.

### Internal Staff

They should be able to use the admin dashboard and Discord tooling to understand current work, commitments, spending, open roles, and operational follow-up.

## Primary Goals

1. Present ForestlyGames as a polished, credible, game-native studio.
2. Keep the public website visually strong without exposing private operations details.
3. Maintain a private admin dashboard for studio operations.
4. Keep Discord workflows connected to the operations data model.
5. Preserve clean project boundaries so future backend services can integrate without turning this repo into a catch-all.

## Non-Goals

The current repository should not become:

- A standalone Java backend service.
- A long-running bot host on Vercel.
- A general community platform.
- A CMS-heavy publishing system.
- A public analytics product.
- A dumping ground for unrelated experiments or local planning notes.

Backend-heavy live-ops telemetry and application-management work may become separate services that integrate with this project.

## Pages and Routes In Scope

- `/`
- `/games`
- `/about`
- `/contact`
- `/admin`
- `/api/auth/*`
- `/api/discord/interactions`
- `/api/cron/budget-digest`

## Success Criteria

### Public Website

- Strong first impression within the first few seconds.
- Premium, cinematic, game-native visual direction.
- Clear game discovery and studio positioning.
- Smooth mobile experience.
- Motion supports the content instead of distracting from it.

### Admin Dashboard

- Clear operational views for projects, budgets, commitments, payments, and activity.
- Protected access through Discord authentication and allowlisted users.
- Internal data remains private.
- Admin workflows stay practical and easy to scan.

### Discord Operations

- Slash commands and interaction flows update the correct records.
- Local worker sync is separated from Vercel-hosted request/response routes.
- Missing optional Discord settings fail safely instead of posting to the wrong channel.

### Repository Health

- Environment values stay out of Git.
- Public documentation describes the real product without exposing private planning details.
- The codebase keeps public pages, admin tools, data access, and Discord integrations separated by responsibility.
- Future Java/Spring Boot services are kept in separate repositories unless there is a strong reason to merge them.

## Build Constraints

- Keep this repo focused on the Next.js website, admin dashboard, API routes, Drizzle schema, and local Discord worker.
- Use Vercel for the request/response web app and cron route.
- Keep long-running Gateway work outside Vercel.
- Keep real secrets in local or host environment variables only.
- Prefer scoped changes over broad rewrites.

## Implementation Guidance

Changes should be evaluated against four questions:

1. Does this improve the public studio site, the private admin dashboard, or the Discord operations workflow?
2. Does it keep internal data private?
3. Does it fit the existing folder and responsibility boundaries?
4. Would the Java ops API be a cleaner home for this work later?
