# Deployment and local review

## Local review isolation

For review sessions, use a fresh local PostgreSQL database and fictional seed data. Do not use production credentials, connect to live Discord/Roblox services, run production migrations, or enable scheduled integrations. The service references below are generic capabilities, not instructions to use a live account during review.

## Generic deployment boundaries

The application can be configured with PostgreSQL, an OAuth provider, and optional scheduled or Discord integration endpoints. Configure credentials only in a deployment secret manager. Use isolated preview data, blank or placeholder examples, explicit authorization scopes, and disabled scheduled integrations until endpoints and permissions have been independently reviewed.

Do not copy production identifiers, archived messages, personal details, or account metrics into this repository.
