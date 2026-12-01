import { readFile } from 'node:fs/promises';
import pg from 'pg';
import { config } from '../../config/environment';

export const pool = new pg.Pool({ connectionString: config.DATABASE_URL });

export async function migrate() {
  const sql = await readFile(new URL('./001-initial.sql', import.meta.url), 'utf8');
  await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock($1, $2)', [285, 1]);
    await db.query(sql);
  });
}

export async function transaction<T>(work: (client: pg.PoolClient) => Promise<T>) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
