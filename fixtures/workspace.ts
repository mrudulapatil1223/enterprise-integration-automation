import { test as base, type APIRequestContext } from '@playwright/test';
import { IntegrateFlow } from '../services/integrateflow';
import { cleanup } from '../database/validation';
import { namespace } from '../test-data/factories';
import { LoginPage } from '../pages/login';
import { WorkspaceTable } from '../components/workspace-table';

type Workspace = ReturnType<typeof namespace> & {
  api: IntegrateFlow;
  request: APIRequestContext;
  setupIntegration: () => ReturnType<IntegrateFlow['integration']>;
};
export const test = base.extend<{ workspace: Workspace; login: LoginPage; table: WorkspaceTable }>({
  workspace: async ({ playwright, baseURL }, use) => {
    const context = await playwright.request.newContext({
      baseURL,
      storageState: 'playwright/.auth/admin.json',
    });
    const api = new IntegrateFlow(context);
    const data = namespace();
    try {
      await use({
        ...data,
        api,
        request: context,
        setupIntegration: async () => {
          const source = await api.connection({ name: data.name('source'), type: 'REST API' });
          const destination = await api.connection({
            name: data.name('destination'),
            type: 'Database',
          });
          return api.integration({
            name: data.name('integration'),
            sourceId: source.id,
            destinationId: destination.id,
            mapping: { customer: 'client' },
          });
        },
      });
    } finally {
      try {
        await cleanup(data.prefix);
      } finally {
        await context.dispose();
      }
    }
  },
  login: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  table: async ({ page }, use) => {
    await use(new WorkspaceTable(page));
  },
});
export { expect } from '@playwright/test';
