# ForestlyGames Documentation

This directory records the product, architecture, visual, motion, and deployment decisions for the ForestlyGames website and operations dashboard.

## Documents

- [PROJECT_BRIEF.md](./PROJECT_BRIEF.md) defines the site purpose, audiences, pages, and product boundaries.
- [ARCHITECTURE.md](./ARCHITECTURE.md) explains the project structure and responsibility boundaries.
- [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md) defines visual rules, reusable patterns, and theme direction.
- [UX_DIRECTION.md](./UX_DIRECTION.md) describes the interaction and page experience goals.
- [MOTION_SPEC.md](./MOTION_SPEC.md) documents animation principles and motion behavior.

## Product Boundary

The current repository owns the public website, private admin dashboard, Discord-authenticated operations tools, and local Discord worker.

Backend-heavy live-ops telemetry work is expected to live in a separate Java/Spring Boot service later. That service can integrate with this dashboard without being added to this repository.
