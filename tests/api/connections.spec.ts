import { z } from 'zod';
import { test, expect } from '../../fixtures/workspace';
import { read } from '../../services/integrateflow';
import { connectionTypes, connectionResponse, errorResponse } from '../../schemas/contracts';
import { title } from '../../utils/test-id';

for (const [index, type] of connectionTypes.entries()) {
  test(
    title('CON-0' + (index + 1), 'Create ' + type),
    { tag: ['@smoke', '@regression'] },
    async ({ workspace }) => {
      const name = workspace.name();
      expect(await workspace.api.connection({ name, type })).toMatchObject({
        name,
        type,
        locked: false,
        reachable: true,
      });
    },
  );
}
for (const [index, invalid] of [
  { name: '', type: 'Database' },
  { name: 'ignored', type: 'Unknown' },
  { name: 'ignored', type: 'Database', reachable: 'false' },
  { name: 'ignored' },
  { type: 'Database' },
  { name: 'ignored', type: 'Database', injected: true },
].entries()) {
  test(
    title('CON-VAL-' + (index + 1), 'Reject invalid connection ' + Object.keys(invalid).join(', ')),
    { tag: '@regression' },
    async ({ workspace }) => {
      const response = await workspace.request.post('/api/connections', { data: invalid });
      expect((await read(response, 400, errorResponse)).error.code).toBe('VALIDATION');
    },
  );
}
test(
  title('CON-07', 'Reject duplicate connection names'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const data = { name: workspace.name(), type: 'Database' as const };
    await workspace.api.connection(data);
    expect(
      (await read(await workspace.request.post('/api/connections', { data }), 409, errorResponse))
        .error.code,
    ).toBe('DUPLICATE');
  },
);
for (const reachable of [true, false]) {
  test(
    title(reachable ? 'CON-08' : 'CON-09', 'Simulated connectivity is ' + reachable),
    { tag: '@regression' },
    async ({ workspace }) => {
      const item = await workspace.api.connection({
        name: workspace.name(),
        type: 'REST API',
        reachable,
      });
      expect(
        await read(
          await workspace.request.post('/api/connections/' + item.id + '/check'),
          200,
          z.object({ reachable: z.boolean() }),
        ),
      ).toEqual({ reachable });
    },
  );
}
test(
  title('CON-10', 'Edit connection name and type'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.api.connection({ name: workspace.name(), type: 'REST API' });
    const name = workspace.name('edited');
    expect(
      await read(
        await workspace.request.put('/api/connections/' + item.id, {
          data: { name, type: 'File Transfer' },
        }),
        200,
        connectionResponse,
      ),
    ).toMatchObject({ id: item.id, name, type: 'File Transfer' });
  },
);
for (const [id, action] of [
  ['CON-11', 'update'],
  ['CON-12', 'delete'],
] as const) {
  test(
    title(id, 'Reject locked connection ' + action),
    { tag: '@regression' },
    async ({ workspace }) => {
      const item = await workspace.api.connection({ name: workspace.name(), type: 'REST API' });
      const path = '/api/connections/' + item.id;
      expect(
        await read(
          await workspace.request.post(path + '/lock', { data: { locked: true } }),
          200,
          connectionResponse,
        ),
      ).toMatchObject({ locked: true });
      const result =
        action === 'update'
          ? await workspace.request.put(path, {
              data: { name: workspace.name(), type: 'Database' },
            })
          : await workspace.request.delete(path);
      expect((await read(result, 409, errorResponse)).error.code).toBe('CONFLICT');
    },
  );
}
test(
  title('CON-13', 'Unlock allows deletion of an unused connection'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.api.connection({ name: workspace.name(), type: 'Message Queue' });
    const path = '/api/connections/' + item.id;
    expect(
      (await workspace.request.post(path + '/lock', { data: { locked: true } })).ok(),
    ).toBeTruthy();
    expect(
      await read(
        await workspace.request.post(path + '/lock', { data: { locked: false } }),
        200,
        connectionResponse,
      ),
    ).toMatchObject({ locked: false });
    expect((await workspace.request.delete(path)).status()).toBe(204);
    expect((await workspace.request.delete(path)).status()).toBe(404);
  },
);
test(
  title('CON-14', 'Referenced connection cannot be deleted'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    expect(
      (
        await read(
          await workspace.request.delete('/api/connections/' + item.sourceId),
          409,
          errorResponse,
        )
      ).error.code,
    ).toBe('REFERENCE');
  },
);
test(
  title('CON-15', 'Combine name search and connection type filter'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.api.connection({ name: workspace.name('db'), type: 'Database' });
    await workspace.api.connection({ name: workspace.name('api'), type: 'REST API' });
    const response = await workspace.request.get('/api/connections', {
      params: { search: workspace.prefix.toUpperCase(), filter: 'Database' },
    });
    expect(await read(response, 200, z.array(connectionResponse))).toEqual([item]);
  },
);
