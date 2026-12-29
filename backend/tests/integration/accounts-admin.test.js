import { expect, it } from 'vitest';
import { db, createBaseData } from './accounts-setup.js';
import { api, signIn } from './accounts-api.js';
import { createAccount, TEST_PASSWORD } from '../helpers/fixtures.js';

const path = '/api/accounts';
const me = cookie => api.get('/api/auth/me').set('Cookie', cookie);
const input = {
  fullName: 'Lan', email: 'lan@example.com', phone: '0909', password: TEST_PASSWORD,
  role: 'STAFF', scopes: [{ campusId: 1, buildingId: 1 }],
};

it('restricts account management to ADMIN', async () => {
  const { staff, applicant } = await createBaseData();
  await api.get(path).expect(401);
  for (const user of [staff, applicant]) {
    const cookie = await signIn(user);
    await api.get(path).set('Cookie', cookie).expect(403);
    await api.post(path).set('Cookie', cookie).send(input).expect(403);
  }
});

it('creates, searches and updates staff with optimistic locking and atomic scope replacement', async () => {
  const { admin } = await createBaseData();
  const cookie = await signIn(admin);
  await db.query("INSERT INTO campus(code,name) VALUES ('LT','LT')");
  await db.query("INSERT INTO building(campus_id,code,name) VALUES (1,'E','E')");
  const create = changes => api.post(path).set('Cookie', cookie).send({ ...input, ...changes });
  await create({ role: 'APPLICANT', scopes: [] }).expect(400);
  await create({ scopes: [{ campusId: 2, buildingId: 1 }] }).expect(400);
  const { body } = await create().expect(201);
  expect(body.scopes).toEqual(input.scopes);
  expect(JSON.stringify(body)).not.toMatch(/password/i);
  await create().expect(409);
  await api.get(path + '?query=lan@').set('Cookie', cookie).expect(200, { items: [body] });
  const url = path + '/' + body.id;
  await api.get(url).set('Cookie', cookie).expect(200, body);
  const staffCookie = await signIn(input);
  const patch = () => api.patch(url).set('Cookie', cookie).send({ role: 'ADMIN', version: 1 });
  expect((await patch().expect(200)).body).toMatchObject({ scopes: [], version: 2, role: 'ADMIN' });
  expect((await patch().expect(409)).body.error.code).toBe('STALE_VERSION');
  expect((await db.query('SELECT * FROM management_scope')).rows).toHaveLength(0);
  await me(staffCookie).expect(401);
  const { rows } = await db.query('SELECT action FROM audit_log WHERE actor_id=$1 ORDER BY id', [admin.id]);
  expect(rows.map(r => r.action)).toEqual(['LOGIN', 'CREATE_ACCOUNT', 'UPDATE_ACCOUNT']);
});

it('revokes all sessions on lock and password reset without removing submitted records', async () => {
  const { admin, applicant } = await createBaseData();
  const cookie = await signIn(admin);
  const url = path + '/' + applicant.id;
  const change = (action, version, password) =>
    api.post(url + '/' + action).set('Cookie', cookie).send({ version, password });
  // A dependent record models a submitted request even before booking migrations ship.
  await db.query('CREATE TABLE submitted_probe (applicant_id bigint REFERENCES account)');
  await db.query('INSERT INTO submitted_probe VALUES ($1)', [applicant.id]);
  const first = await signIn(applicant);
  const second = await signIn(applicant);
  await change('lock', 1).expect(200);
  await me(first).expect(401);
  await change('unlock', 2).expect(200);
  await me(second).expect(401);
  const third = await signIn(applicant);
  await change('reset-password', 3, 'bad').expect(400);
  await me(third).expect(200);
  await change('reset-password', 3, 'New@12345').expect(200);
  await me(third).expect(401);
  await signIn(applicant, 'New@12345');
  expect((await db.query('SELECT * FROM submitted_probe')).rows).toEqual([{ applicant_id: applicant.id }]);
  const { rows } = await db.query('SELECT * FROM audit_log WHERE actor_id=$1 ORDER BY id', [admin.id]);
  expect(rows.map(r => r.action)).toEqual(['LOGIN', 'LOCK', 'UNLOCK', 'RESET_PASSWORD']);
  expect(JSON.stringify(rows.map(r => [r.data_before, r.data_after]))).not.toMatch(/password|New@|\$2b/i);
});

it('refuses to let an ADMIN lock or demote their own account', async () => {
  const { admin } = await createBaseData();
  const cookie = await signIn(admin);
  const url = path + '/' + admin.id;
  for (const res of [
    await api.post(url + '/lock').set('Cookie', cookie).send({ version: 1 }),
    await api.patch(url).set('Cookie', cookie).send({ version: 1, role: 'STAFF' }),
  ]) {
    expect(res.status).toBe(403);
    expect(res.body.error.details).toEqual({ reason: 'SELF_CHANGE' });
  }
  const { body } = await api.patch(url).set('Cookie', cookie).send({ version: 1, role: 'ADMIN', phone: '0911' }).expect(200);
  expect(body).toMatchObject({ role: 'ADMIN', status: 'ACTIVE', version: 2 });
});

it('keeps one active ADMIN when two admins lock each other at once', async () => {
  for (let round = 0; round < 3; round++) {
    const a = await createAccount({ role: 'ADMIN' });
    const b = await createAccount({ role: 'ADMIN' });
    const [cookieA, cookieB] = [await signIn(a), await signIn(b)];
    const results = await Promise.all([
      api.post(path + '/' + b.id + '/lock').set('Cookie', cookieA).send({ version: 1 }),
      api.post(path + '/' + a.id + '/lock').set('Cookie', cookieB).send({ version: 1 }),
    ]);
    const statuses = results.map(r => r.status).sort();
    expect(statuses[0]).toBe(200);
    expect([401, 403]).toContain(statuses[1]);
    const { rows } = await db.query(
      "SELECT count(*)::int AS n FROM account WHERE id = ANY($1) AND status = 'ACTIVE'", [[a.id, b.id]]);
    expect(rows[0].n).toBe(1);
  }
}, 20000);
