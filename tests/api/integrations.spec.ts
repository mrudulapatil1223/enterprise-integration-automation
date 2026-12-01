import { randomUUID } from 'node:crypto';
import { test, expect } from '../../fixtures/workspace';
import { read } from '../../services/integrateflow';
import { integrationResponse, errorResponse } from '../../schemas/contracts';
import { title } from '../../utils/test-id';

test(
  title('INT-01', 'Create an inactive integration with field mapping'),
  { tag: ['@smoke', '@regression'] },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    expect(item).toMatchObject({ active: false, locked: false, mapping: { customer: 'client' } });
    expect(item.sourceId).not.toBe(item.destinationId);
  },
);
for (const [id, reason] of [
  ['INT-02', 'same connection'],
  ['INT-03', 'missing connection'],
  ['INT-04', 'invalid mapping'],
  ['INT-05', 'duplicate name'],
] as const) {
  test(
    title(id, 'Reject integration with ' + reason),
    { tag: '@regression' },
    async ({ workspace }) => {
      const item = await workspace.setupIntegration();
      const data = {
        name: reason === 'duplicate name' ? item.name : workspace.name('invalid'),
        sourceId: item.sourceId,
        destinationId:
          reason === 'same connection'
            ? item.sourceId
            : reason === 'missing connection'
              ? randomUUID()
              : item.destinationId,
        mapping: reason === 'invalid mapping' ? { input: 12 } : {},
      };
      const response = await workspace.request.post('/api/integrations', { data });
      expect(
        (await read(response, reason === 'duplicate name' ? 409 : 400, errorResponse)).error.code,
      ).toBe(
        reason === 'duplicate name'
          ? 'DUPLICATE'
          : reason === 'missing connection'
            ? 'REFERENCE'
            : 'VALIDATION',
      );
    },
  );
}
test(
  title('INT-06', 'Edit integration and replace its mapping'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    const data = {
      name: workspace.name('edited'),
      sourceId: item.destinationId,
      destinationId: item.sourceId,
      mapping: { code: 'reference' },
    };
    expect(
      await read(
        await workspace.request.put('/api/integrations/' + item.id, { data }),
        200,
        integrationResponse,
      ),
    ).toMatchObject(data);
  },
);
test(
  title('INT-07', 'Inactive integration rejects execution'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    const response = await workspace.request.post('/api/integrations/' + item.id + '/execute', {
      data: { payload: {} },
    });
    expect((await read(response, 409, errorResponse)).error.message).toContain('inactive');
    expect(await workspace.api.executions(item.name)).toEqual([]);
  },
);
test(
  title('INT-08', 'Active integration cannot be deleted'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    expect(await workspace.api.activate(item.id)).toMatchObject({ active: true });
    expect(
      (
        await read(
          await workspace.request.delete('/api/integrations/' + item.id),
          409,
          errorResponse,
        )
      ).error.code,
    ).toBe('CONFLICT');
  },
);
test(
  title('INT-09', 'Deactivate and delete an integration'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    await workspace.api.activate(item.id);
    expect(await workspace.api.activate(item.id, false)).toMatchObject({ active: false });
    expect((await workspace.request.delete('/api/integrations/' + item.id)).status()).toBe(204);
  },
);
test(
  title('INT-10', 'Locked integration rejects activation until unlocked'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    const path = '/api/integrations/' + item.id;
    for (const locked of [true, false]) {
      expect(
        await read(
          await workspace.request.post(path + '/lock', { data: { locked } }),
          200,
          integrationResponse,
        ),
      ).toMatchObject({ locked });
      const response = await workspace.request.post(path + '/activation', {
        data: { active: true },
      });
      expect(response.status()).toBe(locked ? 409 : 200);
    }
  },
);
test(
  title('INT-11', 'Reject malformed execution input'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    await workspace.api.activate(item.id);
    const response = await workspace.request.post('/api/integrations/' + item.id + '/execute', {
      data: { payload: [], failure: 'unknown' },
    });
    expect((await read(response, 400, errorResponse)).error.code).toBe('VALIDATION');
  },
);
