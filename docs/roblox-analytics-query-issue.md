# Roblox analytics query issue — September 9, 2026

The existing API key successfully returned DAU for MAD SHOT (10275046115) and daily revenue for My Brainrot House (7937442146), including a real point for August 20. The same key returned HTTP 500 on repeated D1-retention requests for My Brainrot House.

Reproduction, using the existing authorized key as the `x-api-key` header:

- POST `https://apis.roblox.com/analytics-query-api/v1/universes/7937442146/metrics`
- Content-Type: application/json

```json
{"metric":"ForwardD1Retention","granularity":"OneDay","startTime":"2026-08-20T00:00:00Z","endTime":"2026-08-21T00:00:00Z"}
```

The operation used documented metric/date fields and failed after bounded retries. Roblox's [official error table](https://raw.githubusercontent.com/Roblox/creator-docs/main/content/en-us/cloud/guides/analytics/index.md) classifies HTTP 500/code 2000 as an unexpected server error and recommends reporting persistent failures. No support message has been posted. Further upstream investigation should use this reproduction and request trace IDs if available; do not include credentials or private financial data.

The MCP exposes failure as an error and preserves empty series as missing data. It does not substitute zero retention or a different date range. Long-running successful requests can be resumed with `roblox_get_analytics_operation`.
