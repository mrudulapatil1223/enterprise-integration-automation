import { z } from 'zod';
import { test, expect } from '../../fixtures/workspace';
import { read } from '../../services/integrateflow';
import { errorResponse } from '../../schemas/contracts';
import { title } from '../../utils/test-id';

const publication = z.array(z.object({ id: z.string(), accepted: z.boolean() }));
const records = z.array(
  z.object({
    id: z.string(),
    status: z.string(),
    attempts: z.number(),
    history: z.array(z.string()),
  }),
);
for (const [id, failure, state, attempts] of [
  ['MSG-01', 'none', 'Succeeded', 1],
  ['MSG-02', 'transient', 'Succeeded', 2],
  ['MSG-03', 'permanent', 'Dead Letter', 3],
] as const) {
  test(
    title(id, 'Process message with ' + failure + ' failure mode'),
    { tag: ['@integration', '@regression'] },
    async ({ workspace }) => {
      const messageId = workspace.name('message');
      const sent = await workspace.request.post('/api/messages', {
        data: [{ id: messageId, payload: {}, failure }],
      });
      expect(await read(sent, 202, publication)).toEqual([{ id: messageId, accepted: true }]);
      const history = ['Pending', ...Array(attempts - 1).fill('Retrying'), state];
      await expect
        .poll(async () =>
          read(
            await workspace.request.get('/api/messages', {
              params: { search: messageId, filter: state },
            }),
            200,
            records,
          ),
        )
        .toEqual([{ id: messageId, status: state, attempts, history }]);
    },
  );
}
test(
  title('MSG-04', 'Reconcile a bulk publication with mixed outcomes'),
  { tag: ['@integration', '@regression'] },
  async ({ workspace }) => {
    const entries = (['none', 'transient', 'permanent'] as const).map((failure) => ({
      id: workspace.name(failure),
      payload: {},
      failure,
    }));
    expect(
      (
        await read(
          await workspace.request.post('/api/messages', { data: entries }),
          202,
          publication,
        )
      ).filter((entry) => entry.accepted),
    ).toHaveLength(3);
    await expect
      .poll(async () => {
        const result = await read(
          await workspace.request.get('/api/messages', { params: { search: workspace.prefix } }),
          200,
          records,
        );
        return result.map((row) => row.status).sort();
      })
      .toEqual(['Dead Letter', 'Succeeded', 'Succeeded']);
  },
);
test(
  title('MSG-05', 'Duplicate IDs in a batch are accepted once'),
  { tag: ['@integration', '@regression'] },
  async ({ workspace }) => {
    const input = { id: workspace.name('duplicate'), payload: {} };
    expect(
      await read(
        await workspace.request.post('/api/messages', { data: [input, input] }),
        202,
        publication,
      ),
    ).toEqual([
      { id: input.id, accepted: true },
      { id: input.id, accepted: false },
    ]);
  },
);
test(
  title('MSG-06', 'Concurrent deliveries share a single accepted message ID'),
  { tag: ['@integration', '@regression'] },
  async ({ workspace }) => {
    const input = { id: workspace.name('concurrent'), payload: {} };
    const results = await Promise.all(
      Array.from({ length: 5 }, async () =>
        read(await workspace.request.post('/api/messages', { data: [input] }), 202, publication),
      ),
    );
    expect(results.flat().filter((result) => result.accepted)).toHaveLength(1);
    await expect
      .poll(async () =>
        read(
          await workspace.request.get('/api/messages', { params: { search: input.id } }),
          200,
          records,
        ),
      )
      .toEqual([
        { id: input.id, status: 'Succeeded', attempts: 1, history: ['Pending', 'Succeeded'] },
      ]);
  },
);
test(
  title('MSG-07', 'Invalid bulk input leaves no partial publication'),
  { tag: ['@integration', '@regression'] },
  async ({ workspace }) => {
    const sent = await workspace.request.post('/api/messages', {
      data: [
        { id: workspace.name('valid'), payload: {} },
        { id: '', payload: {} },
      ],
    });
    expect((await read(sent, 400, errorResponse)).error.code).toBe('VALIDATION');
    expect(
      await read(
        await workspace.request.get('/api/messages', { params: { search: workspace.prefix } }),
        200,
        records,
      ),
    ).toEqual([]);
  },
);
test(
  title('EXE-01', 'Retry a transient execution and mask nested secrets'),
  { tag: ['@integration', '@regression'] },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    await workspace.api.activate(item.id);
    const client = { name: 'Synthetic', token: 'example-value' };
    const run = await workspace.api.execute(item.id, {
      payload: { customer: client, password: 'example-value' },
      failure: 'transient',
    });
    expect(run.status).toBe('Pending');
    await expect
      .poll(async () => (await workspace.api.executions(run.id, 'Failed'))[0]?.status)
      .toBe('Failed');
    expect((await workspace.request.post('/api/executions/' + run.id + '/retry')).status()).toBe(
      202,
    );
    await expect
      .poll(async () => (await workspace.api.executions(run.id, 'Succeeded'))[0])
      .toMatchObject({
        id: run.id,
        attempts: 2,
        durationMs: expect.any(Number),
        endedAt: expect.any(String),
        request: { customer: { name: client.name, token: '[REDACTED]' }, password: '[REDACTED]' },
        response: { client: { name: client.name, token: '[REDACTED]' } },
      });
  },
);
test(
  title('EXE-02', 'Permanent execution failure stops after three attempts'),
  { tag: ['@integration', '@regression'] },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    await workspace.api.activate(item.id);
    const run = await workspace.api.execute(item.id, { payload: {}, failure: 'permanent' });
    const retry = '/api/executions/' + run.id + '/retry';
    for (let count = 1; count <= 3; count++) {
      await expect
        .poll(async () => (await workspace.api.executions(run.id, 'Failed'))[0]?.attempts)
        .toBe(count);
      expect((await workspace.request.post(retry)).status()).toBe(count < 3 ? 202 : 409);
    }
  },
);
