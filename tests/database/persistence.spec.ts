import { test, expect } from '../../fixtures/workspace';
import { cleanup, pool, transaction } from '../../database/validation';
import { title } from '../../utils/test-id';

test(
  title('DB-01', 'Persist created connection fields'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.api.connection({
      name: workspace.name(),
      type: 'File Transfer',
      reachable: false,
    });
    expect((await pool.query('SELECT * FROM connections WHERE id=$1', [item.id])).rows).toEqual([
      item,
    ]);
  },
);
test(
  title('DB-02', 'Persist integration foreign keys and mapping'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    expect((await pool.query('SELECT * FROM integrations WHERE id=$1', [item.id])).rows).toEqual([
      item,
    ]);
  },
);
test(
  title('DB-03', 'Persist updated state after activation'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    await workspace.api.activate(item.id);
    expect(
      (await pool.query('SELECT active FROM integrations WHERE id=$1', [item.id])).rows,
    ).toEqual([{ active: true }]);
  },
);
test(
  title('DB-04', 'Persist final execution state and mapped values'),
  { tag: ['@integration', '@regression'] },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    await workspace.api.activate(item.id);
    const execution = await workspace.api.execute(item.id, { payload: { customer: 'synthetic' } });
    await expect
      .poll(
        async () =>
          (
            await pool.query('SELECT status,response,"endedAt" FROM executions WHERE id=$1', [
              execution.id,
            ])
          ).rows[0],
      )
      .toMatchObject({
        status: 'Succeeded',
        response: { client: 'synthetic' },
        endedAt: expect.any(Date),
      });
  },
);
test(
  title('DB-05', 'Rollback preceding writes on transaction failure'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const name = workspace.name();
    await expect(
      transaction(async (db) => {
        await db.query(
          "INSERT INTO connections (name,type,reachable) VALUES ($1,'Database',true)",
          [name],
        );
        await db.query(
          "INSERT INTO connections (name,type,reachable) VALUES ($1,'Database',true)",
          [name],
        );
      }),
    ).rejects.toMatchObject({ code: '23505' });
    expect((await pool.query('SELECT id FROM connections WHERE name=$1', [name])).rowCount).toBe(0);
  },
);
test(
  title('DB-06', 'Unique constraint arbitrates concurrent creation'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const data = { name: workspace.name(), type: 'Database' };
    const responses = await Promise.all(
      [1, 2].map(() => workspace.request.post('/api/connections', { data })),
    );
    expect(responses.map((response) => response.status()).sort()).toEqual([201, 409]);
    expect(
      (await pool.query('SELECT id FROM connections WHERE name=$1', [data.name])).rowCount,
    ).toBe(1);
  },
);
test(
  title('DB-07', 'Cleanup is repeatable and preserves sibling resources'),
  { tag: '@regression' },
  async ({ workspace }) => {
    const item = await workspace.setupIntegration();
    const other = await workspace.api.connection({
      name: workspace.name('preserve'),
      type: 'Database',
    });
    await cleanup(workspace.name('integration'));
    await cleanup(workspace.name('integration'));
    expect((await pool.query('SELECT id FROM integrations WHERE id=$1', [item.id])).rowCount).toBe(
      0,
    );
    expect((await pool.query('SELECT id FROM connections WHERE id=$1', [other.id])).rowCount).toBe(
      1,
    );
  },
);
