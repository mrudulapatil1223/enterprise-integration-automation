import express, { type Request, type Response } from 'express';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { z } from 'zod';
import { config } from '../../config/environment';
import * as schema from '../../schemas/contracts';
import { migrate, pool, transaction } from '../database/client';

type Role = (typeof schema.roles)[number];
type Resource = 'connections' | 'integrations';
class HttpError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
  ) {
    super(message);
  }
}
const app = express();
const sessions = new Map<string, { role: Role; expires: number }>();
app.use(express.json({ limit: '100kb' }));
app.get('/health', async (_req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok' });
});
app.post('/api/login', (req, res) => {
  const { username, password } = schema.login.parse(req.body);
  const role = z.enum(schema.roles).safeParse(username);
  if (!role.success || password !== `demo-${username}`)
    throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid credentials');
  const token = randomUUID();
  const maxAge = config.SESSION_TTL_SECONDS;
  sessions.set(token, { role: role.data, expires: Date.now() + maxAge * 1000 });
  res.setHeader(
    'Set-Cookie',
    `session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${maxAge}`,
  );
  res.json({ role: role.data });
});
function token(req: Request) {
  return /(?:^|; *)session=([^;]+)/.exec(req.headers.cookie ?? '')?.[1] ?? '';
}
app.use('/api', (req, res, next) => {
  const session = sessions.get(token(req));
  if (!session || session.expires <= Date.now()) {
    sessions.delete(token(req));
    throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue');
  }
  res.locals.role = session.role;
  next();
});
app.post('/api/logout', (req, res) => {
  sessions.delete(token(req));
  res.clearCookie('session').sendStatus(204);
});
app.get('/api/session', (_req, res) => res.json({ role: res.locals.role }));
function permit(res: Response, ...roles: Role[]) {
  if (!roles.includes(res.locals.role)) throw new HttpError(403, 'FORBIDDEN', 'Permission denied');
}
function found<T>(value: T | undefined): T {
  if (!value) throw new HttpError(404, 'NOT_FOUND', 'Resource not found');
  return value;
}
function conflict(message: string): never {
  throw new HttpError(409, 'CONFLICT', message);
}
const id = z.uuid();
const query = z.object({ search: z.string().default(''), filter: z.string().default('') });

for (const resource of ['connections', 'integrations'] as const satisfies readonly Resource[]) {
  const path = `/api/${resource}`;
  const isConnection = resource === 'connections';
  const fields = isConnection
    ? ['name', 'type', 'reachable']
    : ['name', 'sourceId', 'destinationId', 'mapping'];
  const columns = fields.map((field) => `"${field}"`);
  const values = (req: Request) => {
    const body = (isConnection ? schema.connection : schema.integration).parse(req.body);
    return fields.map((field) => body[field as keyof typeof body]);
  };
  app.get(path, async (req, res) => {
    const { search, filter } = query.parse(req.query);
    const column = isConnection ? 'type' : 'active::text';
    res.json(
      (
        await pool.query(
          `SELECT * FROM ${resource} WHERE strpos(lower(name), lower($1)) > 0 AND ($2 = '' OR ${column} = $2) ORDER BY name`,
          [search, filter],
        )
      ).rows,
    );
  });
  app.post(path, async (req, res) => {
    permit(res, 'admin');
    const params = values(req);
    const result = await pool.query(
      `INSERT INTO ${resource} (${columns.join(',')}) VALUES (${fields.map((_, i) => `$${i + 1}`).join(',')}) RETURNING *`,
      params,
    );
    res.status(201).json(result.rows[0]);
  });
  app.put(`${path}/:id`, async (req, res) => {
    permit(res, 'admin');
    const key = id.parse(req.params.id);
    const params = values(req);
    res.json(
      await transaction(async (db) => {
        const current = found(
          (await db.query(`SELECT * FROM ${resource} WHERE id=$1 FOR UPDATE`, [key])).rows[0],
        );
        if (current.locked) conflict('Resource is locked');
        return (
          await db.query(
            `UPDATE ${resource} SET ${columns.map((field, i) => `${field}=$${i + 2}`).join(',')} WHERE id=$1 RETURNING *`,
            [key, ...params],
          )
        ).rows[0];
      }),
    );
  });
  app.delete(`${path}/:id`, async (req, res) => {
    permit(res, 'admin');
    const key = id.parse(req.params.id);
    await transaction(async (db) => {
      const current = found(
        (await db.query(`SELECT * FROM ${resource} WHERE id=$1 FOR UPDATE`, [key])).rows[0],
      );
      if (current.active || current.locked) conflict('Resource is active or locked');
      await db.query(`DELETE FROM ${resource} WHERE id=$1`, [key]);
    });
    res.sendStatus(204);
  });
  app.post(`${path}/:id/lock`, async (req, res) => {
    permit(res, 'admin');
    const { locked } = z.object({ locked: z.boolean() }).parse(req.body);
    res.json(
      found(
        (
          await pool.query(`UPDATE ${resource} SET locked=$2 WHERE id=$1 RETURNING *`, [
            id.parse(req.params.id),
            locked,
          ])
        ).rows[0],
      ),
    );
  });
}

app.post('/api/connections/:id/check', async (req, res) => {
  permit(res, 'admin', 'operator');
  const row = found(
    (await pool.query('SELECT reachable FROM connections WHERE id=$1', [id.parse(req.params.id)]))
      .rows[0],
  );
  res.json({ reachable: row.reachable });
});
app.post('/api/integrations/:id/activation', async (req, res) => {
  permit(res, 'admin');
  const { active } = z.object({ active: z.boolean() }).parse(req.body);
  const key = id.parse(req.params.id);
  res.json(
    await transaction(async (db) => {
      const row = found(
        (await db.query('SELECT locked FROM integrations WHERE id=$1 FOR UPDATE', [key])).rows[0],
      );
      if (row.locked) conflict('Integration is locked');
      return (
        await db.query('UPDATE integrations SET active=$2 WHERE id=$1 RETURNING *', [key, active])
      ).rows[0];
    }),
  );
});

function mask(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(mask);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [
        key,
        /password|secret|token|authorization|api.?key/i.test(key) ? '[REDACTED]' : mask(entry),
      ]),
    );
  }
  return value;
}
const executionColumns =
  'id, "integrationName", status, "startedAt", "endedAt", "durationMs", request, response, attempts';
app.post('/api/integrations/:id/execute', async (req, res) => {
  permit(res, 'admin', 'operator');
  const { payload, failure } = schema.execution.parse(req.body);
  const key = id.parse(req.params.id);
  const row = await transaction(async (db) => {
    const item = found(
      (await db.query('SELECT * FROM integrations WHERE id=$1 FOR UPDATE', [key])).rows[0],
    );
    if (!item.active) conflict('Integration is inactive');
    const connections = await db.query('SELECT reachable FROM connections WHERE id IN ($1, $2)', [
      item.sourceId,
      item.destinationId,
    ]);
    const outcome = connections.rows.every((connection) => connection.reachable)
      ? failure
      : 'permanent';
    const output = Object.fromEntries(
      Object.entries(item.mapping as Record<string, string>).flatMap(([source, destination]) =>
        Object.hasOwn(payload, source)
          ? [
              [
                destination,
                /password|secret|token|authorization|api.?key/i.test(source)
                  ? '[REDACTED]'
                  : payload[source],
              ],
            ]
          : [],
      ),
    );
    return (
      await db.query(
        `INSERT INTO executions ("integrationId", "integrationName", status, request, response, mapping, failure)
      VALUES ($1,$2,'Pending',$3,$4,$5,$6) RETURNING ${executionColumns}`,
        [key, item.name, mask(payload), mask(output), item.mapping, outcome],
      )
    ).rows[0];
  });
  res.status(202).json({ ...row, response: null });
});
app.get('/api/executions', async (req, res) => {
  const { search, filter } = query.parse(req.query);
  const result = await pool.query(
    `SELECT ${executionColumns} FROM executions
    WHERE (strpos(lower("integrationName"), lower($1)) > 0 OR strpos(id::text, lower($1)) > 0)
      AND ($2='' OR status=$2) ORDER BY "startedAt" DESC`,
    [search, filter],
  );
  res.json(
    result.rows.map((row) => ({
      ...row,
      response: row.status === 'Succeeded' ? row.response : null,
    })),
  );
});
app.post('/api/executions/:id/retry', async (req, res) => {
  permit(res, 'admin', 'operator');
  const key = id.parse(req.params.id);
  await transaction(async (db) => {
    const row = found(
      (await db.query('SELECT status, attempts FROM executions WHERE id=$1 FOR UPDATE', [key]))
        .rows[0],
    );
    if (row.status !== 'Failed' || row.attempts >= 3)
      conflict('Execution is not eligible for retry');
    await db.query(
      `UPDATE executions SET status='Retrying', attempts=attempts+1, "endedAt"=NULL, "durationMs"=NULL WHERE id=$1`,
      [key],
    );
  });
  res.status(202).end();
});

app.post('/api/messages', async (req, res) => {
  permit(res, 'admin', 'operator');
  const input = schema.bulk.parse(req.body);
  const result = await transaction(async (db) => {
    const published = [];
    for (const entry of [...input].sort((a, b) => a.id.localeCompare(b.id))) {
      const inserted = await db.query(
        'INSERT INTO messages (id,payload,failure) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING id',
        [entry.id, mask(entry.payload), entry.failure],
      );
      published.push({ id: entry.id, accepted: inserted.rowCount === 1 });
    }
    return published;
  });
  res.status(202).json(result);
});
app.get('/api/messages', async (req, res) => {
  const { search, filter } = query.parse(req.query);
  res.json(
    (
      await pool.query(
        "SELECT id,payload,status,attempts,history FROM messages WHERE strpos(id,$1)>0 AND ($2='' OR status=$2) ORDER BY id",
        [search, filter],
      )
    ).rows,
  );
});
app.use('/api', () => {
  throw new HttpError(404, 'NOT_FOUND', 'Resource not found');
});
app.use(express.static(resolve('dist')));
app.get('/', (_req, res) => res.sendFile(resolve('dist/index.html')));
app.use((error: unknown, req: Request, res: Response, _next: express.NextFunction) => {
  void _next;
  let problem = new HttpError(500, 'INTERNAL', 'An unexpected error occurred');
  if (error instanceof HttpError) problem = error;
  else if (error instanceof z.ZodError || error instanceof SyntaxError)
    problem = new HttpError(400, 'VALIDATION', 'Invalid request');
  else if (typeof error === 'object' && error && 'code' in error) {
    if (error.code === '23505') problem = new HttpError(409, 'DUPLICATE', 'Name already exists');
    if (error.code === '23503')
      problem = new HttpError(
        req.method === 'DELETE' ? 409 : 400,
        'REFERENCE',
        'Invalid or in-use connection reference',
      );
  }
  console[problem.status >= 500 ? 'error' : 'info'](
    JSON.stringify({
      method: req.method,
      path: req.path,
      status: problem.status,
      code: problem.code,
    }),
  );
  res.status(problem.status).json({ error: { code: problem.code, message: problem.message } });
});

await migrate();
const worker = setInterval(async () => {
  try {
    await pool.query(`UPDATE executions SET status=CASE WHEN status IN ('Pending','Retrying') THEN 'Running'
      WHEN failure='permanent' OR (failure='transient' AND attempts=1) THEN 'Failed' ELSE 'Succeeded' END,
      "endedAt"=CASE WHEN status='Running' THEN clock_timestamp() END,
      "durationMs"=CASE WHEN status='Running' THEN (extract(epoch from clock_timestamp()-"startedAt")*1000)::int END
      WHERE status IN ('Pending','Retrying','Running')`);
    await pool.query(`UPDATE messages SET attempts=attempts+1,
      status=CASE WHEN failure='none' OR (failure='transient' AND attempts>0) THEN 'Succeeded'
        WHEN attempts>=2 THEN 'Dead Letter' ELSE 'Retrying' END,
      history=history || to_jsonb(CASE WHEN failure='none' OR (failure='transient' AND attempts>0) THEN 'Succeeded'::text
        WHEN attempts>=2 THEN 'Dead Letter' ELSE 'Retrying' END)
      WHERE status IN ('Pending','Retrying')`);
  } catch {
    console.error(JSON.stringify({ event: 'processing_cycle_failed' }));
  }
}, 250);
worker.unref();
setInterval(() => {
  for (const [key, session] of sessions) if (session.expires <= Date.now()) sessions.delete(key);
}, 60000).unref();
const server = app.listen(config.APP_PORT, '127.0.0.1', () => {
  const address = server.address();
  if (address && typeof address !== 'string') {
    console.info(JSON.stringify({ event: 'ready', url: `http://127.0.0.1:${address.port}` }));
  }
});
