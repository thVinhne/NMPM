import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pool, query, withTransaction } from '../src/config/db.js';

const DEFAULT_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));

export async function migrate({ dir = DEFAULT_DIR } = {}) {
  await query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    name text PRIMARY KEY,
    applied_at timestamptz NOT NULL DEFAULT now()
  )`);

  const done = new Set((await query('SELECT name FROM schema_migrations')).rows.map((r) => r.name));
  const files = (await readdir(dir)).filter((f) => f.endsWith('.sql')).sort();

  const applied = [];
  for (const file of files) {
    if (done.has(file)) continue;
    const sql = await readFile(path.join(dir, file), 'utf8');
    // Mỗi file chạy cùng việc ghi tên trong MỘT giao dịch: lỗi thì không để lại gì.
    await withTransaction(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
    });
    applied.push(file);
  }
  return applied;
}

// CLI: `node backend/db/migrate.js` (npm run migrate)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const applied = await migrate();
    console.log(applied.length ? `Đã áp dụng: ${applied.join(', ')}` : 'Không có migration mới.');
  } catch (err) {
    console.error('Migration thất bại:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
