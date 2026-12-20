import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, query } from '../../src/config/db.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { createAccount } from '../helpers/fixtures.js';

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
const FK_VIOLATION = '23503';

async function insertCampus(code = 'LT') {
  const { rows } = await query('INSERT INTO campus (code, name) VALUES ($1, $2) RETURNING id', [
    code,
    `Cơ sở ${code}`,
  ]);
  return rows[0].id;
}

async function insertBuilding(campusId, code = 'D') {
  const { rows } = await query(
    'INSERT INTO building (campus_id, code, name) VALUES ($1, $2, $3) RETURNING id',
    [campusId, code, `Dãy ${code}`],
  );
  return rows[0].id;
}

describe('M1 schema: tài khoản, phiên, cơ sở, tòa, phạm vi', () => {
  beforeAll(async () => {
    await rebuildTestDb();
  });

  beforeEach(async () => {
    await resetDb();
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('resetDb', () => {
    it('ném lỗi và không xóa gì khi DATABASE_URL không trỏ tới CSDL có tên kết thúc _test', async () => {
      await createAccount();
      const original = process.env.DATABASE_URL;
      const url = new URL(original);
      url.pathname = '/roombooking';
      process.env.DATABASE_URL = url.toString();
      try {
        await expect(resetDb()).rejects.toThrow(/_test/);
      } finally {
        process.env.DATABASE_URL = original;
      }
      const { rows } = await query('SELECT count(*)::int AS n FROM account');
      expect(rows[0].n).toBe(1);
    });
  });

  describe('account', () => {
    it('chặn email trùng không phân biệt hoa thường', async () => {
      await createAccount({ email: 'A@x.com' });
      await expect(createAccount({ email: 'a@x.com' })).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
      });
    });

    it('chặn vai trò ngoài APPLICANT|STAFF|ADMIN', async () => {
      await expect(createAccount({ role: 'X' })).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('status mặc định ACTIVE, version mặc định 1', async () => {
      const { id } = await createAccount();
      const { rows } = await query('SELECT status, version FROM account WHERE id = $1', [id]);
      expect(rows[0]).toEqual({ status: 'ACTIVE', version: 1 });
    });
  });

  describe('session', () => {
    it('chặn expires_at <= created_at', async () => {
      const { id } = await createAccount();
      await expect(
        query(
          `INSERT INTO session (account_id, token_hash, created_at, expires_at)
           VALUES ($1, 'h1', now(), now() - interval '1 hour')`,
          [id],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        query(
          `INSERT INTO session (account_id, token_hash, created_at, expires_at)
           VALUES ($1, 'h2', '2026-12-07T00:00:00Z', '2026-12-07T00:00:00Z')`,
          [id],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('có chỉ mục một phần theo revoked_at IS NULL', async () => {
      const { rows } = await query(
        "SELECT indexdef FROM pg_indexes WHERE tablename = 'session' AND indexdef ILIKE '%revoked_at IS NULL%'",
      );
      expect(rows).toHaveLength(1);
      expect(rows[0].indexdef).toMatch(/account_id, expires_at/);
    });
  });

  describe('building', () => {
    it('chặn trùng (campus_id, code)', async () => {
      const campusId = await insertCampus();
      await insertBuilding(campusId, 'D');
      await expect(insertBuilding(campusId, 'D')).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
      });
    });
  });

  describe('management_scope', () => {
    it('từ chối gán phạm vi cho tài khoản APPLICANT', async () => {
      const applicant = await createAccount({ role: 'APPLICANT' });
      const campusId = await insertCampus();
      await expect(
        query('INSERT INTO management_scope (staff_id, campus_id) VALUES ($1, $2)', [
          applicant.id,
          campusId,
        ]),
      ).rejects.toThrow(/STAFF/);
    });

    it('chặn hai phạm vi cả cơ sở (building_id null) trùng (staff_id, campus_id)', async () => {
      const staff = await createAccount({ role: 'STAFF' });
      const campusId = await insertCampus();
      await query('INSERT INTO management_scope (staff_id, campus_id) VALUES ($1, $2)', [
        staff.id,
        campusId,
      ]);
      await expect(
        query('INSERT INTO management_scope (staff_id, campus_id) VALUES ($1, $2)', [
          staff.id,
          campusId,
        ]),
      ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    });

    it('chặn building thuộc cơ sở khác campus_id', async () => {
      const staff = await createAccount({ role: 'STAFF' });
      const campusA = await insertCampus('A');
      const campusB = await insertCampus('B');
      const buildingOfB = await insertBuilding(campusB, 'D');
      await expect(
        query(
          'INSERT INTO management_scope (staff_id, campus_id, building_id) VALUES ($1, $2, $3)',
          [staff.id, campusA, buildingOfB],
        ),
      ).rejects.toMatchObject({ code: FK_VIOLATION });
    });

    it('cho phép phạm vi theo tòa hợp lệ và chặn trùng (staff_id, building_id)', async () => {
      const staff = await createAccount({ role: 'STAFF' });
      const campusId = await insertCampus();
      const buildingId = await insertBuilding(campusId, 'E');
      const insert = () =>
        query(
          'INSERT INTO management_scope (staff_id, campus_id, building_id) VALUES ($1, $2, $3)',
          [staff.id, campusId, buildingId],
        );
      await insert();
      await expect(insert()).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    });
  });
});
