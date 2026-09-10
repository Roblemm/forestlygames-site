# MCP field contracts and website terminology

The MCP schemas in `src/lib/forestly-ops-contract.ts` are shared by the Cloudflare tool server and website backend. Tool clients should inspect `tools/list` and `forestly_capabilities`, not infer allowed states from existing database rows. A status absent from current projects can still be supported.

## Projects

| Field | Accepted values / meaning |
| --- | --- |
| status | Planning, Active, Testing, Released, Paused, Cancelled (exact case) |
| priority | low, normal, high; urgent is not a website option |
| projectLead | Display name or handle, not a membership/permission change |
| owningStudioId | Studio UUID; available through forestly_write_project, not forestly_update_project_state |
| budgetRule | normal or paid_only |
| archivedAt | Timestamp with timezone, or null to unarchive; independent of status |
| dates | Calendar dates YYYY-MM-DD; nullable date fields can be cleared with null |

Project status and priority use the website constants in `src/lib/ops/project-status.ts`. Existing historical free-text values are not migrated by this change. An unrelated partial update preserves them; explicitly setting status or priority requires a supported value. Released is a recorded state, not evidence of QA or a Roblox publication.

`forestly_update_project_state` requires mcp:write and supports operational fields. `forestly_write_project` also requires mcp:finance:write and supports studio, funding and budget configuration. Capabilities now lists both sets of fields and separately reports authorization for full configuration. OAuth authorization and backend configuration are separate conditions.

## Commitments and payments

| API status | Website label | Meaning |
| --- | --- | --- |
| APPROVED | Approved | Eligible for payment subject to ledger checks |
| PLANNED | Planned | Planned commitment, not automatically payable |
| PAID | Paid | Derived from recorded payments; cannot be used when creating a commitment |
| CANCELLED | Cancelled | Retained history; not automatically payable |

Payment statuses are Recorded and Pending. Pending is not recorded spend. A commitment update requesting PAID must be covered by recorded payments; the backend derives the resulting state. Currency is a string that must match the commitment when recording payments; changing commitment currency after payment history is rejected. Monetary inputs use decimal strings without symbols or commas. Do not add currencies together. These tools record bookkeeping changes, not transfers.

## Record writes and reads

Creates require every field of the corresponding values object, including explicit nulls for nullable fields. Updates require at least one field and the exact expectedUpdatedAt from the latest read. Omitted fields are preserved; null clears nullable fields. Do not round concurrency timestamps or manufacture a current timestamp. Payment updates use expectedVersion instead; payment creation uses expectedRemaining.

Project configuration, resource, funding-source and account writes default dryRun to false. Commitment creation and update also default false; commitment deletion, Discord posting and Roblox role changes default true. Project-state updates and payment writes do not offer dryRun. A preview does not reserve a version or persist an audit result. After preview, re-read as needed before executing; never change a persisted request payload while reusing its requestId. Use the action-status tool to inspect uncertain outcomes.

Studios, funding sources, resources and accounts are global lists and do not accept projectId. Project-linked lists (roles, activity, memberships, agreements, risks, warnings and Discord links) accept it. Follow nextAfterId with identical filters. Generic record IDs are recordKey values: developer memberships use discord_user_id:project_id and agreements use thread_id; do not assume all list keys are UUIDs.

Resource type and account type remain intentional free-text classifications. Read existing records for naming conventions. Stored account balances are bookkeeping snapshots, not live bank balances.

## Deployment and regression checks

Deploy both the website backend and Cloudflare MCP worker when changing shared contracts. A Git push alone does not establish that the worker was deployed. Refresh the connected client's tool list after worker deployment; cached schemas may still show old fields. Check forestly_capabilities for projectStatuses and projectPriorities.

Contract tests verify accepted and rejected inputs and JSON-schema enum exposure. MCP protocol tests check the actual tools/list response, capabilities and global-versus-project filters. Backend tests cover concurrency, audit rollback, payment-derived status and partial record updates.
