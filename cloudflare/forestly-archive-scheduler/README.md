# Forestly archive scheduler

A separate scheduled Worker that invokes the existing Vercel archive route. It is disabled unless `ARCHIVE_SCHEDULER_ENABLED=true`. It does not handle MCP requests, connect to Neon, or hold Discord credentials.

The pilot cadence is every 30 minutes. Activation also requires `ARCHIVE_SCHEDULER_STOP_AT` (ISO timestamp); set it 24 hours ahead for the first pilot. Expired pilots make no requests. This conservative cadence is not a near-real-time freshness guarantee across all channels.

See [the rollout runbook](../../docs/forestly-archive-rollout.md) for required secret configuration, Vercel plan checks, activation, validation and rollback. Deploy from this directory using Wrangler only after the Vercel archive route is verified. Do not replace the existing MCP Worker's GitHub build path with this package.

```sh
npm ci
npm run typecheck
npx wrangler deploy --dry-run
```
