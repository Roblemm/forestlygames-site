# Forestly Operations Architecture

## Purpose

This document gives a general overview of the operations components in the ForestlyGames site. It intentionally describes system roles and safety boundaries without recording environment-specific identifiers, account details, deployment metrics, or secret values.

## Components

- The Discord interactions endpoint verifies signed requests and dispatches supported commands.
- The archive coordinator reads messages from explicitly approved guilds and advances bounded history cursors over repeated runs.
- Durable state records work ownership, retry delays, channel progress, and archive discovery checkpoints.
- The application database stores archived records and operational state through the shared data-access layer.
- An optional scheduler can invoke the protected archive route. It should remain disabled until its endpoint and credentials are configured in the hosting secret manager.
- The MCP interface exposes authenticated operations to approved clients and keeps write actions behind authorization checks.
- The Roblox experience lookup reads public experience metadata and does not require a private Roblox credential.

## Security boundaries

Credentials belong in the deployment platform's secret manager or an ignored local environment file. Do not place live tokens, account identifiers, personal details, or production configuration values in documentation, fixtures, or example files.

Archive scope comes from an explicit allowlist. A bot's membership in a guild does not grant automatic approval to archive it. Use separate credentials where the application requires distinct bot identities, and grant only the channel permissions required for the approved work.

Operational endpoints must authenticate callers before accessing archive or administrative data. Read-only tools should remain read-only. Review authorization and retention requirements before enabling new scopes or scheduled work.

## Local development and validation

Use the repository's package scripts for database migrations, seeding, type checks, unit tests, and linting. Local tests should use isolated test storage and fictional fixtures. Do not point test commands at a production database.

Before enabling a scheduler, verify its route, secret configuration, bounded workload, retry behavior, and persisted progress. Monitor failures and backlog through the application's normal operational tools.

## Limitations

Backfill is intentionally incremental. Completion time depends on the configured workload and remote service limits. Missing permissions can prevent discovery; previously deleted content cannot be recovered. A successful local test confirms the tested code path, not a production deployment or a service-level freshness guarantee.