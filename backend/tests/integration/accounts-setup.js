import { beforeAll, beforeEach, afterAll } from 'vitest';
import * as db from '../../src/config/db.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { createAccount } from '../helpers/fixtures.js';
import { makeClock } from '../helpers/clock.js';

export { db };
export const clock = makeClock('2026-12-01T00:00:00Z');

beforeAll(rebuildTestDb);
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
