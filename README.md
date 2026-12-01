# IntegrateFlow

IntegrateFlow is a fictional enterprise integration workspace and its Playwright automation suite. It models the handoff from connection validation through field mapping, execution, monitoring and recovery using synthetic data.

```mermaid
flowchart LR
    User[Browser] --> Dashboard[React dashboard]
    Dashboard --> API[Express API]
    API --> DB[(PostgreSQL)]
    Worker[Processing loop] --> DB
    Playwright --> Dashboard
    Playwright --> API
    Playwright --> DB
    Playwright --> Reports[HTML and Excel reports]
```

## Getting started

Install Node.js 24, npm, and Docker with Compose. Open a terminal in the repository root and run the following commands. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

```sh
npm run setup
npm run app:start
```

Open `http://127.0.0.1:4173`. Use the seeded demo accounts below. These credentials are for the local simulator only and must not be used in production.

| Username | Demo password | Permissions                           |
| -------- | ------------- | ------------------------------------- |
| admin    | demo-admin    | Configure, operate and monitor        |
| operator | demo-operator | Test connections, execute and monitor |
| viewer   | demo-viewer   | View resources and monitoring         |

## Application screenshots

![IntegrateFlow sign-in screen](docs/screenshots/sign-in.png)

![IntegrateFlow connection management workspace](docs/screenshots/workspace.png)

Linux workstations may need browser system packages. Run `npx playwright install --with-deps` where supported. Copy `.env.example` to `.env` to override the database URL, application port, session TTL or Playwright worker and timeout settings. Docker Compose starts PostgreSQL 17 on loopback. The API applies the SQL migration on startup and readiness checks PostgreSQL. For an existing PostgreSQL instance, set `DATABASE_URL` and run `npm run app:serve`.

## Tests and reports

| Command                      | Scope                                                 |
| ---------------------------- | ----------------------------------------------------- |
| `npm test`                   | Service and all three browser projects                |
| `npm run test:smoke`         | Pull request gate on Chromium and the service project |
| `npm run test:ui`            | Chromium UI scenarios                                 |
| `npm run test:api`           | API and authorization scenarios                       |
| `npm run test:db`            | PostgreSQL persistence and transaction scenarios      |
| `npm run test:e2e`           | Full Chromium workflow                                |
| `npm run test:regression`    | Chromium and service regression                       |
| `npm run test:headed`        | Chromium with a visible browser                       |
| `npm run test:cross-browser` | Chromium, Firefox and WebKit                          |
| `npm run lint`               | ESLint                                                |
| `npm run typecheck`          | Strict TypeScript validation                          |
| `npm run report`             | Paths to the latest completed HTML and Excel pair     |
| `npm run app:stop`           | Stop the managed application and Compose services     |

Playwright starts the application and waits for readiness when a server is unavailable. PostgreSQL must already be running. Each run generates a timestamped directory under `reports/`. Open its `index.html` for offline Excel download and Print / Save PDF. Keep `results.xlsx` beside the HTML. Playwright HTML reports, custom reports and failure traces are generated under `playwright-report/`, `reports/` and `test-results/`; these run artifacts are intentionally excluded from Git.

## Framework

React and Vite provide the UI. Express validates contracts with Zod and persists resources through node-postgres. Test fixtures use Faker and a run namespace. Login page and table objects coordinate browser interactions, the service layer validates API responses, and PostgreSQL helpers verify persistence and remove test-owned records. The suite covers authentication, authorization, resource lifecycle, request validation, execution recovery, message reconciliation and cross-layer workflows.

### Validation evidence

The local generated reports from 1 December 2026 show a completed full run with 95 passing executions (32.8 seconds) and a smoke run with 12 passing executions (10.4 seconds). These are historical local results, not results from this publication review. Generated reports and traces are excluded from Git; this summary and the sanitized screenshots are retained for portfolio review.

For this publication review, ESLint, TypeScript validation and the production build passed. Playwright listed 95 configured executions. A smoke rerun was attempted but could not start because PostgreSQL was unavailable at `127.0.0.1:5432` and Docker was not installed. The current review therefore does not claim a fresh passing test run.

GitHub Actions installs dependencies with `npm ci`, validates lint and types, and runs smoke tests on pull requests. Run the **IntegrateFlow validation** workflow manually for regression. Its artifacts include custom reports, Playwright HTML and available failure evidence.

- [Architecture](docs/architecture.md)
- [Test strategy](docs/test-strategy.md)
- [Test scenarios](docs/test-scenarios.md)
- [Technical decisions](docs/technical-decisions.md)
- [Known limitations and future enhancements](docs/known-limitations.md)
