import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, query } from '../../src/config/db.js';
import { rebuildTestDb } from '../helpers/db.js';

const SCRIPT = fileURLToPath(new URL('../../../scripts/e2e-seed.js', import.meta.url));

describe('e2e:seed', () => {
  beforeAll(rebuildTestDb);
  afterAll(() => pool.end());

  it('xác nhận lịch cho cả ngày đặt xa nhất (hôm nay + 14)', async () => {
    await promisify(execFile)(process.execPath, [SCRIPT], {
      env: { ...process.env, DATABASE_URL_E2E: process.env.DATABASE_URL },
    });
    const { rows } = await query(
      `SELECT count(*)::int AS n FROM schedule_coverage
       WHERE date = (now() AT TIME ZONE 'Asia/Ho_Chi_Minh')::date + 14`,
    );
    expect(rows[0].n).toBe(4);
  });

  it('từ chối CSDL không có đuôi _test trước khi chạy migration', async () => {
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = '/khong_ton_tai_dev';
    await expect(promisify(execFile)(process.execPath, [SCRIPT], {
      env: { ...process.env, DATABASE_URL_E2E: url.href },
    })).rejects.toMatchObject({ stderr: expect.stringContaining('_test') });
  });
});
