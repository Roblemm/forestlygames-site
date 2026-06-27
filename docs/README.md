# ForestlyGames Documentation

This directory records the product, architecture, visual, motion, and deployment decisions for the ForestlyGames website and operations dashboard.

## Documents

- [PROJECT_BRIEF.md](./PROJECT_BRIEF.md) defines the site purpose, audiences, pages, and product boundaries.
- [ARCHITECTURE.md](./ARCHITECTURE.md) explains the project structure and responsibility boundaries.
- [REPOSITORY_BOUNDARIES.md](./REPOSITORY_BOUNDARIES.md) defines what stays in this repo and what belongs in the separate Java ops API.
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) defines visual rules, reusable patterns, and theme direction.
- [UX_DIRECTION.md](./UX_DIRECTION.md) describes the interaction and page experience goals.
- [MOTION_SPEC.md](./MOTION_SPEC.md) documents animation principles and motion behavior.

## Product Boundary

The current repository owns the public website, private admin dashboard, Discord-authenticated operations tools, current database schema, and local Discord worker.

Backend-heavy live-ops telemetry and application-management work should live in the separate Java/Spring Boot ops API once that service begins.
