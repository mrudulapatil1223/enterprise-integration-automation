import { test as setup, expect } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import { roles } from '../schemas/contracts';

for (const role of roles) {
  setup('Authenticate ' + role, async ({ request }) => {
    await mkdir('playwright/.auth', { recursive: true });
    const response = await request.post('/api/login', {
      data: { username: role, password: 'demo-' + role },
    });
    expect(response.ok()).toBeTruthy();
    await request.storageState({ path: `playwright/.auth/${role}.json` });
  });
}
