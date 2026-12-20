import { pool, query } from '../../src/config/db.js';
import { migrate } from '../../db/migrate.js';

function assertTestDatabase() {
  const url = process.env.DATABASE_URL;
  const name = url ? new URL(url).pathname.replace(/^\//, '') : '';
  if (!name.endsWith('_test')) {
    throw new Error(
      `Từ chối thao tác: CSDL "${name}" không có tên kết thúc bằng _test (chỉ chạy trên CSDL test).`,
    );
  }
}

/** Xóa sạch dữ liệu mọi bảng (trừ schema_migrations), đặt lại IDENTITY. */
export async function resetDb() {
  assertTestDatabase();
  const { rows } = await query(
    "SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> 'schema_migrations'",
  );
  if (rows.length === 0) return;
  const names = rows.map((r) => `"${r.tablename}"`).join(', ');
  await pool.query(`TRUNCATE ${names} RESTART IDENTITY CASCADE`);
}

/** Dựng lại schema từ đầu trên CSDL test: xóa schema public rồi chạy toàn bộ migration. */
export async function rebuildTestDb() {
  assertTestDatabase();
  await pool.query('DROP SCHEMA public CASCADE');
  await pool.query('CREATE SCHEMA public');
  await migrate();
}
