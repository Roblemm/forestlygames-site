# MCP capability expansion — September 10, 2026

The MCP now exposes 46 tools. This release fixes agreement editing and source-level analytics while reusing Neon, the admin finance models, the payment mutation engine and existing OAuth scopes. No schema migration or new paid service is required.

| Domain | Exposed capability | Evidence / limits |
| --- | --- | --- |
| Commitments | Search by C-code, UUID, person, project and status; create, patch, preview, delete without payment history | C076 75 → 90 preview passed against production; no actual payment or agreement change during deployment verification |
| Payments | Existing create/correct plus audited deletion of erroneous payment records | Uses shared finance mutation rules; deleting a record does not reverse a real-world transfer |
| Projects | Existing project state update expanded to names, status, dates, notes and archive state; full create/update adds studio, funding source and budgets | Full configuration tool requires both project and finance scopes; QA and publish state are not certified by editing status |
| Finance references | List/create/update recorded accounts, resource valuations and funding sources; read studios/caps | Native currency and stored USD equivalents remain separate; accounts are bookkeeping, not live bank feeds |
| Operations | Read open roles, admin/project audit trails, Discord project links, developer memberships, agreement threads, risk events and warnings | Reuses existing records; does not invent inferred blockers or duplicate data sources |
| Roblox analytics | 112 documented metrics, valid dimensions/granularities/retention, source breakdowns, filters, aggregate/day/week/month/intraday queries where supported | Data availability differs by experience. Catalog discovery is not a guarantee every metric has data. Roblox enforces metric compatibility and permissions |
| Roblox dimension discovery | Discover actual source labels, product IDs, funnel step values and other metric dimensions; resume pending operations | Production impression query returned Search and ContinueToPlay. Dimension-values query also completed successfully |
| Roblox state | Public experience state plus Open Cloud universe/place configuration | Production universe configuration read succeeded with the existing key |
| Roblox groups | Existing member/role reads and scoped role changes | No ranks changed during verification |
| Discord | Existing approved-guild archive/search/timeline/freshness tools | No new Discord posting permission or tool in this release |

Official analytics catalog source: https://github.com/Roblox/creator-docs/blob/main/content/en-us/cloud/guides/analytics/metrics.md (retrieved September 10, 2026). Query semantics: https://create.roblox.com/docs/cloud/guides/analytics. Universe/place reads: https://create.roblox.com/docs/cloud/reference/features/universes.

## Financial integrity

New commitment and reference-record writers use PostgreSQL transactions, per-request advisory locks, optimistic timestamps and existing audit logs. Identical retries return the recorded result. Changed payloads with reused request IDs fail. Commitment/payment concurrency uses the same commitment row lock as the existing payment writer. Currency cannot change after payment history exists; pending payments cannot exceed the revised balance. Paid status is derived from recorded payments and cancelled status stays cancelled. Audit failure rolls the mutation back. Deletes require explicit intent and preserve audit evidence; commitment delete defaults to preview.

The original merged code had duplicated fields in a Discord test fixture, which prevented TypeScript from building. This release removes only the duplicate line. Finance UI and the active-first archive scheduler are preserved.

## Using the new capabilities

Refresh the ChatGPT app to fetch the new tools and changed input schemas. Existing finance-write consent covers commitment and reference-record changes. Full project configuration additionally requires project-write consent. Ask the agent to read a record first, preview sensitive changes, and then execute the requested change with the returned timestamp/version. To analyze acquisition, discover the metric, call roblox_get_analytics with breakdown=[AcquisitionSource], and retain returned source labels. Use dimension discovery for valid filter values; do not guess product IDs or funnel-step labels.

## Remaining boundaries

This is a substantial expansion, not unrestricted admin/Roblox parity. Admin authentication/permission management, Discord message posting, Roblox publishing/server restarts, asset/product configuration writes, arbitrary SQL and Studio execution are not added here. Product/funnel/economy analytics require data collected by Roblox/the experience; missing or unavailable results are not zero. Query large datasets in appropriately sized time windows. No unrelated production records were mutated to prove a write tool.
