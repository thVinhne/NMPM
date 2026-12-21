import { afterAll, beforeAll, beforeEach } from 'vitest';
import request from 'supertest';
import { createApp } from '../../src/app.js';
import * as db from '../../src/config/db.js';
import { loadConfig } from '../../src/config/env.js';
import { makeClock } from '../helpers/clock.js';
import { createAccount, createBaseData, TEST_PASSWORD } from '../helpers/fixtures.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';

export { db };
export const clock = makeClock('2026-12-14T00:00:00Z');
export let buildingId;
export let admin;
let app;

beforeAll(async () => {
  await rebuildTestDb();
  app = await createApp({ db, clock, config: loadConfig(process.env) });
});
afterAll(() => db.pool.end());

export async function asRole(role) {
  const agent = request.agent(app);
  if (role) {
    const { email } = await createAccount({ role });
    await agent.post('/api/auth/login').send({ email, password: TEST_PASSWORD }).expect(200);
  }
  return agent;
}

beforeEach(async () => {
  await resetDb();
  clock.set('2026-12-14T00:00:00Z');
  const { buildingIds } = await createBaseData();
  buildingId = Number(Object.values(buildingIds)[0]);
  admin = await asRole('ADMIN');
});
