import request from 'supertest';
import { createApp } from '../../src/app.js';
import { loadConfig } from '../../src/config/env.js';
import { db, clock } from './accounts-setup.js';
import { TEST_PASSWORD } from '../helpers/fixtures.js';

export const api = request(await createApp({ db, clock, config: loadConfig(process.env) }));
export async function signIn(account, password = TEST_PASSWORD) {
  const res = await api.post('/api/auth/login').send({ email: account.email, password }).expect(200);
  return res.headers['set-cookie'][0].split(';')[0];
}
