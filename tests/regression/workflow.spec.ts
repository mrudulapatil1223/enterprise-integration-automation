import { test, expect } from '../../fixtures/workspace';
import { pool } from '../../database/validation';
import { title } from '../../utils/test-id';

test.use({ storageState: 'playwright/.auth/admin.json' });
test(
  title('E2E-01', 'Configure, execute, verify and retire an integration'),
  { tag: ['@e2e', '@smoke', '@integration', '@regression'] },
  async ({ page, workspace, table }) => {
    const endpoints = [
      { name: workspace.name('source'), type: 'REST API' },
      { name: workspace.name('destination'), type: 'Database' },
    ];
    const name = workspace.name('workflow');
    await page.goto('/');
    for (const endpoint of endpoints) {
      await page.getByRole('button', { name: 'New connection' }).click();
      await page.getByLabel('Name', { exact: true }).fill(endpoint.name);
      await page.getByLabel('Type', { exact: true }).selectOption(endpoint.type);
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('status')).toHaveText('Changes saved');
      await table.search(endpoint.name);
      await table.row(endpoint.name).getByRole('button', { name: 'Test connection' }).click();
      await expect(page.getByRole('status')).toHaveText('Connection reachable');
    }
    await page.getByRole('button', { name: 'Integrations', exact: true }).click();
    await page.getByRole('button', { name: 'New integration' }).click();
    await page.getByLabel('Name', { exact: true }).fill(name);
    await page.getByLabel('Source').selectOption({ label: endpoints[0].name });
    await page.getByLabel('Destination').selectOption({ label: endpoints[1].name });
    await page.getByLabel('Field mapping (JSON)').fill('{"customer":"client"}');
    await page.getByRole('button', { name: 'Save' }).click();
    await table.search(name);
    await table.row(name).getByRole('button', { name: 'Activate', exact: true }).click();
    await table.row(name).getByRole('button', { name: 'Execute' }).click();
    await page.getByLabel('Request payload (JSON)').fill('{"customer":"Example Account"}');
    await page.getByRole('button', { name: 'Queue execution' }).click();
    const execution = table.row(name);
    await expect(execution.getByRole('cell', { name: 'Succeeded' })).toBeVisible();
    await execution.getByText('Payloads', { exact: true }).click();
    await expect(execution.getByText(/"client": "Example Account"/)).toBeVisible();
    expect(
      (
        await pool.query('SELECT status,response FROM executions WHERE "integrationName"=$1', [
          name,
        ])
      ).rows,
    ).toEqual([{ status: 'Succeeded', response: { client: 'Example Account' } }]);
    await page.getByRole('button', { name: 'Integrations', exact: true }).click();
    await table.search(name);
    await table.row(name).getByRole('button', { name: 'Deactivate' }).click();
    await expect(
      table.row(name).getByRole('cell', { name: 'Inactive', exact: true }),
    ).toBeVisible();
    await table.row(name).getByRole('button', { name: 'Delete' }).click();
    await expect(table.row(name)).toHaveCount(0);
    await page.getByRole('button', { name: 'Connections', exact: true }).click();
    for (const endpoint of endpoints) {
      await table.search(endpoint.name);
      await table.row(endpoint.name).getByRole('button', { name: 'Delete' }).click();
      await expect(table.row(endpoint.name)).toHaveCount(0);
    }
  },
);
