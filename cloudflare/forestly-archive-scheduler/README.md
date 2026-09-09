# Forestly archive scheduler

A separate scheduled Worker that invokes the existing Vercel archive route. It is disabled unless `ARCHIVE_SCHEDULER_ENABLED=true`. It does not handle MCP requests, connect to Neon, or hold Discord credentials.

The pilot cadence is every 30 minutes. Activation also requires `ARCHIVE_SCHEDULER_STOP_AT` (ISO timestamp); set it 24 hours ahead for the first pilot. Expired pilots make no requests. This conservative cadence is not a near-real-time freshness guarantee across all channels.

See [the rollout runbook](../../docs/forestly-archive-rollout.md) for required secret configuration, Vercel plan checks, activation, validation and rollback. Deploy from this directory using Wrangler only after the Vercel archive route is verified. Do not replace the existing MCP Worker's GitHub build path with this package.

```sh
npm ci
npm run typecheck
npx wrangler deploy --dry-run
```

`POST /run` provides an authenticated diagnostic trigger using the same bounded job and pilot expiry as cron. Send the scheduler credential in an Authorization bearer header, never a URL. Unauthenticated requests return 401. This endpoint returns only execution status, not archive contents. A manual cloud invocation does not prove cron fired; use Cloudflare scheduled invocation analytics and Neon checkpoints for that check.

Workers fetch uses `redirect: "manual"` and rejects non-2xx responses. Do not use Node's `redirect: "error"` here: Workers rejects that option before making the network request.
