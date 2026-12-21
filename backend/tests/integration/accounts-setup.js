import { beforeAll, beforeEach, afterAll } from 'vitest';
import * as db from '../../src/config/db.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { createAccount } from '../helpers/fixtures.js';
import { makeClock } from '../helpers/clock.js';

export { db };
export const clock = makeClock('2026-12-01T00:00:00Z');

beforeAll(async () => {
  await rebuildTestDb();
  // Chỉ dùng trên CSDL test trước khi có migration của #2. Luôn ưu tiên bảng thật.
  if (!(await db.query("SELECT to_regclass('audit_log') AS name")).rows[0].name) {
    await db.query(`CREATE TABLE audit_log (
      id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      actor_id bigint REFERENCES account, request_id bigint, occurred_at timestamptz DEFAULT now(),
      object_type varchar(100) NOT NULL, object_id varchar(100) NOT NULL, action varchar(100) NOT NULL,
      reason varchar(500), data_before jsonb, data_after jsonb, correlation_id uuid NOT NULL
    )`);
  }
});
beforeEach(async () => {
  await resetDb();
  clock.set('2026-12-01T00:00:00Z');
});
afterAll(() => db.pool.end());

export async function createBaseData() {
  const admin = await createAccount({ role: 'ADMIN' });
  const staff = await createAccount({ role: 'STAFF' });
  const applicant = await createAccount();
  return { admin, staff, applicant };
}
