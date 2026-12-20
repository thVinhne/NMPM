import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it } from 'vitest';
import { pool, query } from '../../src/config/db.js';
import { migrate } from '../../db/migrate.js';

async function dropProbeTables() {
  await query('DROP TABLE IF EXISTS migrate_probe_a, migrate_probe_b, schema_migrations');
}

describe('migrate', () => {
  let dir;

  beforeEach(async () => {
    await dropProbeTables();
    dir = await mkdtemp(path.join(tmpdir(), 'migrate-test-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
    await dropProbeTables();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('áp dụng theo thứ tự tên file; chạy lần hai trả mảng rỗng', async () => {
    // Ghi file 0002 trước để chắc chắn thứ tự dựa trên tên, không dựa trên thứ tự tạo file.
    await writeFile(path.join(dir, '0002_b.sql'), 'CREATE TABLE migrate_probe_b (id int);');
    await writeFile(path.join(dir, '0001_a.sql'), 'CREATE TABLE migrate_probe_a (id int);');

    expect(await migrate({ dir })).toEqual(['0001_a.sql', '0002_b.sql']);
    expect(await migrate({ dir })).toEqual([]);
  });

  it('file lỗi cú pháp không được ghi lại và không để bảng một nửa; file trước đó vẫn giữ', async () => {
    await writeFile(path.join(dir, '0001_a.sql'), 'CREATE TABLE migrate_probe_a (id int);');
    await writeFile(
      path.join(dir, '0002_b.sql'),
      'CREATE TABLE migrate_probe_b (id int); SELEC oops;',
    );

    await expect(migrate({ dir })).rejects.toThrow();

    const applied = await query('SELECT name FROM schema_migrations ORDER BY name');
    expect(applied.rows.map((r) => r.name)).toEqual(['0001_a.sql']);

    const tables = await query(
      "SELECT to_regclass('migrate_probe_a') AS a, to_regclass('migrate_probe_b') AS b",
    );
    expect(tables.rows[0].a).not.toBeNull();
    expect(tables.rows[0].b).toBeNull();
  });
});
