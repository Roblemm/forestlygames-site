# Contributing

This project is organized as a production web application with a public studio site, private admin tools, database-backed operations records, and Discord integrations.

## Development Expectations

- Keep changes scoped to the feature or fix being worked on.
- Keep public pages, admin pages, data access, and Discord integration code separated by responsibility.
- Prefer existing project patterns before adding new abstractions.
- Keep environment values out of Git.
- Run lint and build checks before merging changes.
- Update documentation when setup, deployment, or architecture changes.
- Keep public documentation product-facing and operational. Avoid personal process notes or audience-specific framing.

## Code Organization

- `src/app/(marketing)` contains the public site routes.
- `src/app/admin` contains private admin routes and server actions.
- `src/app/api` contains HTTP endpoints for auth, cron, and Discord interactions.
- `src/components` contains reusable UI and page components.
- `src/db` contains the Drizzle database client and schema.
- `src/lib` contains reusable domain logic, integrations, formatting, and queries.
- `scripts` contains command-line utilities and local worker entrypoints.
- `drizzle` contains database migrations and migration metadata.

## Verification

Run these checks before considering a change complete:

```powershell
npm run lint
npm run build
```

Some build paths require production-like environment values. Use `.env.example` to see the expected names and keep local values in `.env.local`.
