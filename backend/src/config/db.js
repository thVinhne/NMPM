import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

dotenv.config({ path: fileURLToPath(new URL('../../../.env', import.meta.url)), quiet: true });

export const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export function query(text, params, client) {
  return (client ?? pool).query(text, params);
}

export async function withTransaction(fn) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export function sortedUniqueIds(ids) {
  return [...new Set(ids)].sort((a, b) => a - b);
}

export async function lockRooms(client, roomIds) {
  await client.query('SELECT id FROM room WHERE id = ANY($1) ORDER BY id FOR UPDATE', [
    sortedUniqueIds(roomIds),
  ]);
}
