import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { pool, query, sortedUniqueIds, withTransaction } from '../../src/config/db.js';

describe('sortedUniqueIds', () => {
  it('loại trùng và sắp tăng dần', () => {
    expect(sortedUniqueIds([3, 1, 3, 2])).toEqual([1, 2, 3]);
  });
});

describe('withTransaction', () => {
  beforeAll(async () => {
    await query('DROP TABLE IF EXISTS tx_probe');
    await query('CREATE TABLE tx_probe (v int)');
  });
  afterAll(async () => {
    await query('DROP TABLE IF EXISTS tx_probe');
    await pool.end();
  });

  it('rollback khi hàm ném lỗi', async () => {
    await expect(
      withTransaction(async (client) => {
        await query('INSERT INTO tx_probe VALUES (1)', [], client);
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    const { rows } = await query('SELECT count(*)::int AS n FROM tx_probe');
    expect(rows[0].n).toBe(0);
  });

  it('commit khi thành công và trả kết quả', async () => {
    const result = await withTransaction(async (client) => {
      await query('INSERT INTO tx_probe VALUES (2)', [], client);
      return 'ok';
    });
    expect(result).toBe('ok');
    const { rows } = await query('SELECT count(*)::int AS n FROM tx_probe');
    expect(rows[0].n).toBe(1);
  });
});
