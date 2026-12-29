import { expect, it } from 'vitest';
import { db } from './accounts-setup.js';
import { api } from './accounts-api.js';
import { runConcurrently } from '../helpers/clock.js';
import { createAccount, TEST_PASSWORD } from '../helpers/fixtures.js';

const input = { email: 'nguoidk01@example.com', fullName: 'An', phone: '0909', unitName: 'CNTT', password: TEST_PASSWORD };
const variant = '  NguoiDK01@Example.COM ';
const register = data => api.post('/api/auth/register').send({ ...input, ...data });
const login = data => api.post('/api/auth/login').send({ email: variant, password: input.password, ...data });
const me = cookie => api.get('/api/auth/me').set('Cookie', cookie);

it('TC-01/02/04: normalizes email, reads profile and invalidates the old cookie', async () => {
  const { body } = await register().expect(201);
  expect(body).toEqual({ id: expect.any(Number), email: input.email, fullName: 'An', role: 'APPLICANT' });
  expect((await db.query('SELECT password_hash FROM account')).rows[0].password_hash).not.toBe(input.password);
  expect((await db.query("SELECT * FROM audit_log WHERE action='REGISTER'")).rows).toHaveLength(1);
  expect((await register({ email: variant }).expect(409)).body.error.code).toBe('CONFLICT');
  expect((await db.query('SELECT id FROM account')).rows).toHaveLength(1);
  const result = await login().expect(200);
  const cookie = result.headers['set-cookie'][0];
  expect(cookie).toMatch(/^sid=.*HttpOnly.*SameSite=Lax/);
  const sid = cookie.split(';')[0];
  await me(sid).expect(200, { ...body, phone: input.phone, defaultUnitName: 'CNTT' });
  await api.post('/api/auth/logout').set('Cookie', sid).expect(204);
  await me(sid).expect(401);
});

it('serializes competing registrations via the unique index', async () => {
  const results = await runConcurrently([() => register(), () => register({ email: variant })]);
  expect(results.map(r => r.value.status).sort()).toEqual([201, 409]);
});

it('TC-03: reports invalid fields without creating accounts', async () => {
  for (const [path, value] of [['password', 'abc12345'], ['password', 'A1😀😀😀'],
    ['password', 'Abc@1234' + 'á'.repeat(33)], ['fullName', '   '], ['phone'], ['unitName'],
    ...['fullName', 'phone', 'unitName'].map(key => [key, 'a'.repeat(101)])]) {
    const { body } = await register({ [path]: value }).expect(400);
    expect(body.error.code).toBe('VALIDATION_ERROR');
    expect(body.error.details.fields[0].path).toBe(path);
  }
  expect((await db.query('SELECT id FROM account')).rows).toHaveLength(0);
});

it('TC-04/05: rejects bad credentials uniformly and only discloses a lock after verification', async () => {
  await createAccount({ email: input.email, status: 'LOCKED' });
  for (const data of [{ email: 'other@example.com' }, { password: 'wrong' }]) {
    const res = await login(data).expect(401);
    expect(res.body.error.message).toBe('Email hoặc mật khẩu chưa đúng');
    expect(res.headers['set-cookie']).toBeUndefined();
  }
  const res = await login().expect(403);
  expect(res.body.error).toMatchObject({ code: 'FORBIDDEN', details: { reason: 'ACCOUNT_LOCKED' } });
  expect(res.headers['set-cookie']).toBeUndefined();
  await api.get('/api/auth/me').expect(401);
});
