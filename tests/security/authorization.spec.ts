import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { test, expect } from '../../fixtures/workspace';
import { read } from '../../services/integrateflow';
import { errorResponse } from '../../schemas/contracts';
import { title } from '../../utils/test-id';

for (const [id, cookie] of [
  ['SEC-01', ''],
  ['SEC-02', 'session=' + randomUUID()],
] as const) {
  test(
    title(id, cookie ? 'Reject invalid session cookie' : 'Require authentication on the API'),
    { tag: ['@smoke', '@regression'] },
    async ({ request }) => {
      expect(
        (
          await read(
            await request.get('/api/connections', { headers: { cookie } }),
            401,
            errorResponse,
          )
        ).error.code,
      ).toBe('UNAUTHENTICATED');
    },
  );
}
for (const [id, role, path] of [
  ['SEC-03', 'viewer', '/api/connections'],
  ['SEC-04', 'operator', '/api/connections'],
  ['SEC-05', 'viewer', '/api/integrations'],
  ['SEC-06', 'viewer', '/api/messages'],
] as const) {
  test(
    title(id, role + ' cannot create ' + path.split('/').at(-1)),
    { tag: '@regression' },
    async ({ playwright, baseURL }) => {
      const context = await playwright.request.newContext({
        baseURL,
        storageState: `playwright/.auth/${role}.json`,
      });
      try {
        expect(
          (await read(await context.post(path, { data: {} }), 403, errorResponse)).error.code,
        ).toBe('FORBIDDEN');
      } finally {
        await context.dispose();
      }
    },
  );
}
for (const [id, resourceId, status, code] of [
  ['SEC-07', 'bad-id', 400, 'VALIDATION'],
  ['SEC-08', randomUUID(), 404, 'NOT_FOUND'],
] as const) {
  test(
    title(id, 'Return consistent error for ' + (status === 400 ? 'malformed ID' : 'unknown ID')),
    { tag: '@regression' },
    async ({ workspace }) => {
      expect(
        (
          await read(
            await workspace.request.delete('/api/connections/' + resourceId),
            status,
            errorResponse,
          )
        ).error.code,
      ).toBe(code);
    },
  );
}
test(
  title('SEC-09', 'Logout invalidates the old session server-side'),
  { tag: '@regression' },
  async ({ request }) => {
    expect(
      (
        await request.post('/api/login', { data: { username: 'viewer', password: 'demo-viewer' } })
      ).ok(),
    ).toBeTruthy();
    const [cookie] = (await request.storageState()).cookies;
    expect((await request.post('/api/logout')).status()).toBe(204);
    expect(
      (
        await request.get('/api/session', { headers: { cookie: `${cookie.name}=${cookie.value}` } })
      ).status(),
    ).toBe(401);
  },
);
test(
  title('SEC-10', 'Reject a previously valid session after expiry'),
  { tag: '@regression' },
  async ({ playwright }) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'application/backend/server.ts'], {
      env: { ...process.env, APP_PORT: '0', SESSION_TTL_SECONDS: '2' },
      stdio: ['ignore', 'pipe', 'inherit'],
      windowsHide: true,
    });
    const closed = once(child, 'close');
    let stdout = '';
    child.stdout.on('data', (chunk: Buffer) => {
      stdout += chunk.toString();
    });
    try {
      await expect.poll(() => stdout, { timeout: 10000 }).toMatch(/http:\/\/127\.0\.0\.1:\d+/);
      const baseURL = stdout.match(/http:\/\/127\.0\.0\.1:\d+/)![0];
      const session = await playwright.request.newContext({ baseURL });
      try {
        expect(
          (
            await session.post('/api/login', {
              data: { username: 'viewer', password: 'demo-viewer' },
            })
          ).status(),
        ).toBe(200);
        expect((await session.get('/api/session')).status()).toBe(200);
        const [cookie] = (await session.storageState()).cookies;
        await expect
          .poll(async () =>
            (
              await session.get('/api/session', {
                headers: { cookie: cookie.name + '=' + cookie.value },
              })
            ).status(),
          )
          .toBe(401);
      } finally {
        await session.dispose();
      }
    } finally {
      child.kill();
      await closed;
    }
  },
);
