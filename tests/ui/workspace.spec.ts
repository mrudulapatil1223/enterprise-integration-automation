import { test, expect } from '../../fixtures/workspace';
import { title } from '../../utils/test-id';

test(
  title('UI-01', 'Sign in as admin'),
  { tag: ['@smoke', '@regression'] },
  async ({ login, page }) => {
    await login.signIn('admin', 'demo-admin');
    await expect(page.getByRole('heading', { name: 'Connections' })).toBeVisible();
    await expect(page.getByTestId('session-role')).toHaveText('admin');
  },
);
for (const [id, user, password, reason] of [
  ['UI-02', 'admin', 'wrong', 'invalid password'],
  ['UI-03', 'unknown', 'demo-admin', 'unknown username'],
] as const) {
  test(title(id, 'Reject ' + reason), { tag: '@regression' }, async ({ login, page }) => {
    await login.signIn(user, password);
    await expect(page.getByRole('alert')).toHaveText('Invalid credentials');
  });
}
test(
  title('UI-04', 'An anonymous browser sees the sign-in screen'),
  { tag: '@regression' },
  async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Workspace' })).toHaveCount(0);
  },
);
test(
  title('UI-05', 'Sign out and reload as anonymous'),
  { tag: '@regression' },
  async ({ login, page }) => {
    await login.signIn('viewer', 'demo-viewer');
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.reload();
    await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible();
  },
);
for (const [id, role] of [
  ['UI-06', 'viewer'],
  ['UI-07', 'operator'],
] as const) {
  test.describe(role, () => {
    test.use({ storageState: `playwright/.auth/${role}.json` });
    test(
      title(id, 'Limit workspace actions for ' + role),
      { tag: '@regression' },
      async ({ page, table, workspace }) => {
        const item = await workspace.api.connection({ name: workspace.name(), type: 'REST API' });
        await page.goto('/');
        await table.search(item.name);
        await expect(table.row(item.name)).toBeVisible();
        await expect(page.getByRole('button', { name: 'New connection' })).toHaveCount(0);
        await expect(table.row(item.name).getByRole('button', { name: 'Edit' })).toHaveCount(0);
        await expect(
          table.row(item.name).getByRole('button', { name: 'Test connection' }),
        ).toHaveCount(role === 'operator' ? 1 : 0);
      },
    );
  });
}
test.describe('admin workspace', () => {
  test.use({ storageState: 'playwright/.auth/admin.json' });
  test(
    title('UI-08', 'Create, filter and delete a connection'),
    { tag: '@regression' },
    async ({ page, table, workspace }) => {
      const name = workspace.name();
      await page.goto('/');
      await page.getByRole('button', { name: 'New connection' }).click();
      await page.getByLabel('Name', { exact: true }).fill(name);
      await page.getByLabel('Type', { exact: true }).selectOption('Database');
      await page.getByRole('button', { name: 'Save' }).click();
      await expect(page.getByRole('status')).toHaveText('Changes saved');
      await table.search(name);
      await expect(table.row(name)).toBeVisible();
      await page.getByLabel('Filter').selectOption('REST API');
      await expect(table.row(name)).toHaveCount(0);
      await page.getByLabel('Filter').selectOption('Database');
      await expect(table.row(name)).toBeVisible();
      await table.row(name).getByRole('button', { name: 'Delete' }).click();
      await expect(page.getByRole('status')).toHaveText('Resource deleted');
      await expect(table.row(name)).toHaveCount(0);
    },
  );
  test(
    title('UI-09', 'Locked connections replace edit with unlock'),
    { tag: '@regression' },
    async ({ page, table, workspace }) => {
      const item = await workspace.api.connection({
        name: workspace.name(),
        type: 'File Transfer',
      });
      await page.goto('/');
      await table.search(item.name);
      const row = table.row(item.name);
      await row.getByRole('button', { name: 'Lock', exact: true }).click();
      await expect(row.getByRole('button', { name: 'Edit' })).toHaveCount(0);
      await row.getByRole('button', { name: 'Unlock' }).click();
      await expect(row.getByRole('button', { name: 'Edit' })).toBeVisible();
    },
  );
  test(
    title('UI-10', 'Publish and monitor a successful message'),
    { tag: '@regression' },
    async ({ page, table, workspace }) => {
      const id = workspace.name('message');
      await page.goto('/');
      await page.getByRole('button', { name: 'Messages', exact: true }).click();
      await page.getByRole('button', { name: 'Publish messages' }).click();
      await page.getByLabel('Messages (JSON array)').fill(JSON.stringify([{ id, payload: {} }]));
      await page.getByRole('button', { name: 'Publish', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('1 messages accepted');
      await table.search(id);
      await expect(
        table.row(id).getByRole('cell', { name: 'Succeeded', exact: true }),
      ).toBeVisible();
    },
  );
  test(
    title('UI-11', 'Retry a failed execution from monitoring'),
    { tag: '@regression' },
    async ({ page, table, workspace }) => {
      const item = await workspace.setupIntegration();
      await workspace.api.activate(item.id);
      const run = await workspace.api.execute(item.id, { payload: {}, failure: 'transient' });
      await page.goto('/');
      await page.getByRole('button', { name: 'Executions', exact: true }).click();
      await table.search(run.id);
      const row = table.row(run.id);
      await expect(row.getByRole('cell', { name: 'Failed', exact: true })).toBeVisible();
      await row.getByRole('button', { name: 'Retry', exact: true }).click();
      await expect(page.getByRole('status')).toHaveText('Retry queued');
      await expect(row.getByRole('cell', { name: 'Succeeded', exact: true })).toBeVisible();
    },
  );
});
