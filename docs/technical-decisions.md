# Technical decisions

- Use node-postgres with a checked-in SQL migration to expose constraints and transaction behavior directly.
- Use a state machine over persisted rows to simulate execution progression and message retries locally.
- Use unique test namespaces and ordered database cleanup to support parallel workers.
- Use shared Zod request and response contracts, with strict request validation on resource payloads.
- Generate HTML and Excel in the same reporter pass to keep status, identifiers and elapsed times consistent.

The initial Chromium regression run found an ambiguous label association on the connection type selector. Two browser scenarios timed out waiting for the exact label. Connection type, source and destination selectors now use explicit label associations.

The execution retry endpoint now sends a bodyless HTTP 202. The previous plain-text success body was incompatible with the dashboard's JSON response handler. A browser scenario covers retrying from execution monitoring.

ExcelJS uses a pinned transitive UUID dependency that resolves the advisory reported by npm audit. The resulting workbook and image exports were checked after a lockfile-based install.
