# Architecture

The React dashboard calls an Express API served from the same origin. The API uses Zod validation, role authorization, and PostgreSQL foreign keys, unique constraints and row locks. The database is the source of truth for connections, integrations, messages and execution state. A periodic processor advances queued work. Execution payloads are masked before persistence.

Application code lives under `application/`. Automation lives under `tests/` with separate page objects, fixtures, API services and database helpers. The custom reporter derives both export formats from the same completed Playwright results.
