import supertest from 'supertest';
import { beforeAll, beforeEach } from 'vitest';
import { createApp } from '../../src/app.js';
import * as db from '../../src/config/db.js';
import { loadConfig } from '../../src/config/env.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { loadPa04Fixture } from '../helpers/pa04.js';

export function useBookingApi() {
  const test = {};
  beforeAll(rebuildTestDb);
  beforeEach(async () => {
    await resetDb();
    test.fixture = await loadPa04Fixture();
    test.api = supertest(await createApp({ db, clock: test.fixture.clock, config: loadConfig(process.env) }));
    test.cookie = await test.signIn('NDK1');
  });
  test.signIn = async (key) => {
    const { email, password } = test.fixture.accounts[key];
    const { headers } = await test.api.post('/api/auth/login').send({ email, password }).expect(200);
    return headers['set-cookie'][0].split(';')[0];
  };
  test.holdData = (overrides = {}) => ({
    roomId: Number(test.fixture.rooms.D101.id), dayPartCode: 'MORNING',
    startsAt: '2026-12-14T08:00:00+07:00', endsAt: '2026-12-14T10:00:00+07:00',
    attendeeCount: 35, equipment: [{ equipmentId: Number(test.fixture.equipment.projector.id), quantity: 1 }],
    ...overrides,
  });
  test.hold = (overrides, cookie = test.cookie) => test.api.post('/api/holds').set('Cookie', cookie).send(test.holdData(overrides));
  return test;
}
