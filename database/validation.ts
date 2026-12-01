import { pool, transaction } from '../application/database/client';

export { pool, transaction };
export async function cleanup(prefix: string) {
  await transaction(async (db) => {
    await db.query('DELETE FROM messages WHERE starts_with(id,$1)', [prefix]);
    await db.query('DELETE FROM integrations WHERE starts_with(name,$1)', [prefix]);
    await db.query('DELETE FROM connections WHERE starts_with(name,$1)', [prefix]);
  });
}
