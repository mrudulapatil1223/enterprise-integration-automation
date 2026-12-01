# Test strategy

Run smoke scenarios for pull requests, the full Chromium and service regression set on demand, and browser projects across Chromium, Firefox and WebKit. Cover contract failures alongside successful writes and validate critical outcomes against PostgreSQL. Use UI locators and web-first assertions for browser changes, and bounded polling for asynchronous final states.

Each workspace fixture generates a run and test namespace. Cleanup runs in fixture teardown and deletes only matching messages, integrations and connections in dependency order. Playwright retries are disabled. The standard report retains diagnostic traces for failed attempts independently of the enterprise report.
