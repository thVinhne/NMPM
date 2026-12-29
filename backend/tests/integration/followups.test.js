// Các điểm nhỏ nêu trong review #14–#20 và #16.
import bcrypt from 'bcrypt';
import supertest from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { checkAvailability } from '../../src/common/availability.js';
import * as db from '../../src/config/db.js';
import { loadConfig } from '../../src/config/env.js';
import { resetDb } from '../helpers/db.js';
import { createRequest } from '../helpers/fixtures.js';
import { useBookingApi } from './booking-api.js';

const t = useBookingApi();
const at = (time, day = '14') => `2026-12-${day}T${time}:00+07:00`;
const room = (code) => Number(t.fixture.rooms[code].id);
const post = (cookie, path, body) => t.api.post(path).set('Cookie', cookie).send(body);
const seed = (overrides = {}) => createRequest({ roomId: room('D101'), applicantId: t.fixture.accounts.NDK1.id,
  status: 'APPROVED', attendeeCount: 35, startsAt: at('08:00'), endsAt: at('10:00'), ...overrides });
const submit = (holdId, extra = {}) => post(t.cookie, '/api/requests', {
  operationId: crypto.randomUUID(), holdId, unitName: 'Khoa', activityName: 'Họp', purpose: 'Sinh hoạt', ...extra,
});
const warnings = async () => (await db.query("SELECT id FROM email_outbox WHERE kind = 'WARNING'")).rowCount;

async function appWith({ database = db, config = {} } = {}) {
  return supertest(await createApp({ db: database, clock: t.fixture.clock,
    config: { ...loadConfig(process.env), ...config } }));
}

describe('tài khoản và phiên', () => {
  it('đăng ký băm mật khẩu ngoài giao dịch', async () => {
    let inside = false;
    const api = await appWith({ database: { ...db, withTransaction: (action) => db.withTransaction(async (client) => {
      inside = true;
      try { return await action(client); } finally { inside = false; }
    }) } });
    const seen = [];
    const hash = bcrypt.hash.bind(bcrypt);
    const spy = vi.spyOn(bcrypt, 'hash').mockImplementation((...args) => { seen.push(inside); return hash(...args); });
    try {
      await api.post('/api/auth/register').send({ email: 'moi@example.com', fullName: 'Mới', phone: '0909',
        unitName: 'Khoa', password: 'Abc@12345' }).expect(201);
    } finally {
      spy.mockRestore();
    }
    expect(seen).toEqual([false]);
  });

  it('đăng nhập sai không phải chờ khóa dòng tài khoản', async () => {
    const holder = await db.pool.connect();
    try {
      await holder.query('BEGIN');
      await holder.query('SELECT id FROM account WHERE id = $1 FOR UPDATE', [t.fixture.accounts.NDK2.id]);
      const response = await t.api.post('/api/auth/login')
        .send({ email: t.fixture.accounts.NDK2.email, password: 'Sai@12345' }).timeout(3000);
      expect(response.status).toBe(401);
    } finally {
      await holder.query('ROLLBACK');
      holder.release();
    }
  });

  it.each([true, false])('cờ Secure của cookie theo cấu hình %s', async (cookieSecure) => {
    const api = await appWith({ config: { cookieSecure } });
    const { headers } = await api.post('/api/auth/login')
      .send({ email: t.fixture.accounts.NDK1.email, password: t.fixture.accounts.NDK1.password }).expect(200);
    expect(headers['set-cookie'][0].includes('; Secure')).toBe(cookieSecure);
  });

  it('COOKIE_SECURE ghi đè mặc định theo NODE_ENV', () => {
    const base = { DATABASE_URL: 'x' };
    expect(loadConfig({ ...base, NODE_ENV: 'production' }).cookieSecure).toBe(true);
    expect(loadConfig({ ...base, NODE_ENV: 'production', COOKIE_SECURE: 'false' }).cookieSecure).toBe(false);
    expect(loadConfig({ ...base, COOKIE_SECURE: 'true' }).cookieSecure).toBe(true);
    expect(loadConfig(base).cookieSecure).toBe(false);
  });
});

describe('giữ chỗ và hồ sơ', () => {
  it('ký tự NUL bị từ chối 400 thay vì lỗi 500', async () => {
    const { body } = await t.hold().expect(201);
    const response = await submit(body.id, { activityName: 'a\u0000b' }).expect(400);
    expect(response.body.error.details.fields[0].path).toBe('activityName');
    await t.api.get('/api/requests?code=%00').set('Cookie', t.cookie).expect(400);
    await post(await t.signIn('CB1'), '/api/incidents',
      { roomId: room('D101'), startsAt: at('07:30'), endsAt: at('11:00'), description: 'a\u0000b' }).expect(400);
  });

  it('không hủy được chỗ giữ đã gửi thành hồ sơ', async () => {
    const { body } = await t.hold().expect(201);
    await submit(body.id).expect(201);
    const response = await t.api.delete(`/api/holds/${body.id}`).set('Cookie', t.cookie).expect(409);
    expect(response.body.error.details.reason).toBe('HOLD_SUBMITTED');
  });

  it('giữ phòng không tồn tại trả 404', async () => {
    const response = await t.hold({ roomId: 999999 }).expect(404);
    expect(response.body.error.code).toBe('NOT_FOUND');
  });

  it('lỗi đọc lịch được ghi log', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const client = { query: vi.fn().mockRejectedValue(new Error('Read failed')) };
      await checkAvailability(client, { roomId: 1, startsAt: new Date(at('08:00')), endsAt: new Date(at('09:00')),
        now: t.fixture.clock.now() });
      expect(spy).toHaveBeenCalledWith(expect.objectContaining({ task: 'availability' }));
    } finally {
      spy.mockRestore();
    }
  });
});

describe('thời gian đã qua', () => {
  const later = () => t.fixture.clock.set(at('12:00', '15'));

  it('không đổi phòng cho hồ sơ đã kết thúc', async () => {
    const { requestId } = await seed();
    await post(await t.signIn('CB1'), '/api/incidents',
      { roomId: room('D101'), startsAt: at('07:30'), endsAt: at('11:00'), description: 'Sự cố' }).expect(201);
    later();
    const response = await post(await t.signIn('CB1'), `/api/impacts/${requestId}/change-room`,
      { version: 2, newRoomId: room('E101'), reason: 'x' }).expect(409);
    expect(response.body.error.details.reason).toBe('BOOKING_ENDED');
  });

  it('sự cố và lịch cho thời gian đã qua không cảnh báo hồ sơ đã kết thúc', async () => {
    await seed();
    later();
    const incident = await post(await t.signIn('CB1'), '/api/incidents',
      { roomId: room('D101'), startsAt: at('07:30'), endsAt: at('11:00'), description: 'Cũ' }).expect(201);
    expect(incident.body.impact.approvedRequestIds).toEqual([]);
    const preview = await post(await t.signIn('QTV1'), '/api/impact-preview',
      { kind: 'SCHEDULE', roomId: room('D101'), startsAt: at('08:00'), endsAt: at('10:00') }).expect(200);
    expect(preview.body.approved).toBe(0);
    expect(await warnings()).toBe(0);
  });

  it('nới rộng khoảng chặn đã gây ảnh hưởng không gửi thêm cảnh báo', async () => {
    await seed();
    const admin = await t.signIn('QTV1');
    const confirmedImpact = { invalidatedHolds: 0, pending: 0, approved: 1 };
    const { body } = await post(admin, '/api/room-blocks', { roomId: room('D101'), blockType: 'OTHER',
      reason: 'Sửa cửa', startsAt: at('08:00'), endsAt: at('09:00'), confirmedImpact }).expect(201);
    await t.api.patch(`/api/room-blocks/${body.id}`).set('Cookie', admin)
      .send({ version: 1, endsAt: at('09:30'), confirmedImpact }).expect(200);
    expect(await warnings()).toBe(1);
    expect((await db.query('SELECT id FROM impact_event')).rowCount).toBe(2);
  });
});

describe('nhật ký chỉ thêm mới', () => {
  it('TRUNCATE audit_log bị chặn, resetDb vẫn dọn được CSDL test', async () => {
    await t.hold().expect(201);
    await expect(db.query('TRUNCATE audit_log CASCADE')).rejects.toThrow(/append-only/);
    await resetDb();
    await expect(db.query('TRUNCATE audit_log CASCADE')).rejects.toThrow(/append-only/);
  });
});
