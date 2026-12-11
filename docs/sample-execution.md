# Sample IntegrateFlow execution

The [11 December 2026 GitHub Actions run](https://github.com/mrudulapatil1223/enterprise-integration-automation/actions/runs/48733353249) executed commit `43125ce` on an Ubuntu runner. Docker Compose started PostgreSQL 17 and reported it healthy. Lint and TypeScript checks passed.

| Test command | Projects | Result |
| --- | --- | --- |
| `npm run test:regression` | Service and Chromium | 71 passed in 14.1 seconds |

The workflow uploaded Playwright HTML and the custom HTML and Excel reports as `playwright-results`. Firefox and WebKit were outside the scope of this run. This summary omits raw test data and browser artifacts.

A separate clean-checkout run of `npm test` against a disposable native PostgreSQL 17 database passed all 95 executions in 51.9 seconds across the service, Chromium, Firefox and WebKit projects. The local run generated Playwright HTML and custom HTML and Excel reports.
