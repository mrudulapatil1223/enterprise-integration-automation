import { defineConfig, devices } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { config } from './config/environment';

process.env.PW_RUN_ID ??= randomUUID().slice(0, 8);

export default defineConfig({
  testDir: './tests',
  fullyParallel: true,
  workers: config.PW_WORKERS,
  timeout: config.PW_TIMEOUT_MS,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  use: { baseURL: config.baseURL, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  reporter: [['list'], ['html', { open: 'never' }], ['./reporters/enterprise.ts']],
  projects: [
    { name: 'auth', testMatch: /auth\.setup\.ts/ },
    {
      name: 'service',
      testMatch: /(?:api|database|security|integration)[/\\].*\.spec\.ts/,
      dependencies: ['auth'],
    },
    ...(['chromium', 'firefox', 'webkit'] as const).map((name, index) => ({
      name,
      testMatch: /(?:ui|regression)[/\\].*\.spec\.ts/,
      dependencies: ['auth'],
      use: { ...devices[['Desktop Chrome', 'Desktop Firefox', 'Desktop Safari'][index]] },
    })),
  ],
  webServer: {
    command: 'npm run app:serve',
    url: config.baseURL + '/health',
    reuseExistingServer: !process.env.CI,
    timeout: 60000,
  },
});
