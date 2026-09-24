# Forestly read and free-tier assessment — 2026-09-09

## Verified scope

Read-only inspection of signed-in Cloudflare, Neon and Vercel dashboards, live Neon read benchmarks, and local MCP protocol tests. No deployment, scheduler activation, dashboard configuration change, or production archive write was performed. Benchmark requests run through the local MCP handler against real Neon, not the deployed Cloudflare runtime or ChatGPT connector.

## Account observations

- Neon Free: 6.71/100 CU-hours since September 1; approximately 0.09/0.5 GB project storage; 0.04/5 GB network transfer. Compute autoscaling is 0.25–2 CU with scale-to-zero after five minutes of inactivity. The dashboard can lag usage.
- Vercel Hobby: 12K/1M function invocations, 6m26s/4h active CPU, 0.45/360 GB-hours provisioned memory in the displayed August 10–September 9 period. Production overview showed an August 8 deployment, commit `07eed33`; the new hosted implementation is not deployed.
- Cloudflare existing MCP: 43 invocations and zero errors in the displayed 24-hour window. The active version showed 2.99 ms median CPU across only five invocations. This small sample does not establish CPU safety for large archive responses. Logs and traces were disabled. Wrangler CLI is not authenticated.

## Live reads

Archive: 83,679 messages. PostgreSQL database size: 64,806,912 bytes, a different measure from dashboard project storage. Three reads per case; medians below are descriptive, not a load test or reliable tail-latency estimate. No message content or credentials are included in the saved benchmark files.

| Tool | Page size | Median elapsed ms | Full MCP response bytes |
|---|---:|---:|---:|
| Timeline | 50 | 63 | 68,137 |
| Timeline | 100 | 42 | 137,243 |
| Timeline | 200 | 73 | 258,398 |
| Timeline | 500 | 86 | 626,639 |
| Search (`project`) | 50 | 87 | 113,338 |
| Search (`project`) | 100 | 118 | 243,041 |
| Search (`project`) | 200 | 65 | 488,445 |

The 200-search/500-timeline maxima are application page-size choices, not monthly message quotas. Responses can already be hundreds of KB at these sizes. Keep those caps and use the added `hasMore`/`nextCursor` fields for larger reads. Continue with identical filters until `hasMore=false`. New inserts after the initial snapshot are excluded; concurrent edits can still affect search membership. Tests traverse 1,201 messages without omissions or duplicates, including equal timestamps and microsecond boundaries.

Search previously wrapped non-null content in `COALESCE`, preventing use of the existing full-text expression index. Matching the existing index expression fixes that. EXPLAIN confirmed GIN index use. Before/after timings are saved in the benchmark JSON files; small samples and cache state prevent attributing every timing difference to this change.

## Ingestion budget and pilot

Polling every minute keeps Neon awake. Minimum compute alone would consume `0.25 × 24 × 30 = 180 CU-hours/month`, exceeding the observed 100-hour allowance. Frequent MCP reads can also keep it awake even if ingestion runs less often.

The disabled scheduler now defaults to every 30 minutes. With 40 seconds of work plus five idle minutes at minimum compute, a simplified estimate is about 34 CU-hours/month, before website/MCP activity and autoscaling. This is an estimate, not a guarantee. At 40 channels per run, 580 channels need at least 7.5 hours per rotation. This cadence tests the mechanism; it does not meet near-real-time freshness across every channel.

Next production test: deploy the isolated archive slice and MCP, validate one authenticated invocation and cursor resumption, then run a supervised 24-hour pilot with the Gateway stopped. Verify known new messages and edits, complete channel coverage, duplicates, permission failures, rate limits, and measured CU-hours/CPU/network growth. Disable the scheduler at the end and choose cadence/batching from those results. Do not enable the minute-level schedule. Near-real-time coverage on the current free budget needs further optimization or a changed freshness requirement.

The laptop-off test remains outstanding. Dashboard access alone does not deploy the new route or prove ingestion. Keep the Gateway fallback until cloud freshness is observed.
