import { expect, it } from 'vitest';
import { query } from '../../src/config/db.js';
import { createRequest } from '../helpers/fixtures.js';
import { useBookingApi } from './booking-api.js';

const t = useBookingApi();

function seed(code, day, overrides = {}) {
  return createRequest({
    code, roomId: t.fixture.rooms.D101.id, applicantId: t.fixture.accounts.NDK1.id,
    startsAt: `2026-12-${day}T08:00:00+07:00`, endsAt: `2026-12-${day}T10:00:00+07:00`,
    ...overrides,
  });
}

const get = (path, cookie = t.cookie) => t.api.get(path).set('Cookie', cookie);

it('liệt kê đúng chủ sở hữu, sắp theo ngày gửi và lọc mã, trạng thái, ngày sử dụng', async () => {
  await seed('HS-2026-12-00001', '14');
  await seed('HS-2026-12-00002', '21', { status: 'APPROVED' });
  await seed('HS-2026-12-00003', '20', { applicantId: t.fixture.accounts.NDK2.id });
  const first = await get('/api/requests').expect(200);
  expect(first.body.items.map(({ code }) => code)).toEqual(['HS-2026-12-00002', 'HS-2026-12-00001']);
  const filtered = await get('/api/requests?code=00002&status=APPROVED&from=2026-12-21&to=2026-12-21').expect(200);
  expect(filtered.body.items).toMatchObject([{ code: 'HS-2026-12-00002', currentRoom: { code: 'D101' }, needsManualHandling: false }]);
  await get('/api/requests?from=2026-12-22&to=2026-12-21').expect(400);
});

it('chi tiết có mốc thời gian theo thứ tự và lý do', async () => {
  const { requestId } = await seed('HS-2026-12-00001', '14', { status: 'REJECTED' });
  await query(`INSERT INTO audit_log (request_id, occurred_at, object_type, object_id, action, reason, correlation_id)
               VALUES ($1, '2026-12-09T01:00Z', 'REQUEST', $1::bigint::text, 'REJECT', 'Thiếu thông tin', gen_random_uuid()),
                      ($1, '2026-12-08T01:00Z', 'REQUEST', $1::bigint::text, 'SUBMIT', NULL, gen_random_uuid())`, [requestId]);
  const { body } = await get(`/api/requests/${requestId}`).expect(200);
  expect(body).toMatchObject({ id: Number(requestId), status: 'REJECTED', initialRoom: { code: 'D101' },
    equipment: [], impacts: [], timeline: [{ action: 'SUBMIT', reason: null }, { action: 'REJECT', reason: 'Thiếu thông tin' }] });
  expect(body).not.toHaveProperty('applicantId');
});

it('TC-14: người đăng ký khác nhận 403 và không nhận nội dung hồ sơ', async () => {
  const { requestId } = await seed('HS-2026-12-00001', '14');
  const response = await get(`/api/requests/${requestId}`, await t.signIn('NDK2')).expect(403);
  expect(response.body.error.code).toBe('FORBIDDEN');
  expect(response.text).not.toContain('HS-2026-12-00001');
});

it('ADMIN xem được chi tiết hồ sơ bất kỳ nhưng không được hủy hay liệt kê', async () => {
  const { requestId } = await seed('HS-2026-12-00001', '14');
  const owner = await get(`/api/requests/${requestId}`).expect(200);
  const admin = await t.signIn('QTV1');
  await get(`/api/requests/${requestId}`, admin).expect(200, owner.body);
  await get('/api/requests/999999', admin).expect(404);
  await t.api.post(`/api/requests/${requestId}/cancel`).set('Cookie', admin).send({ version: 1 }).expect(403);
  await get('/api/requests', admin).expect(403);
  expect((await query('SELECT status FROM booking_request')).rows).toEqual([{ status: 'PENDING' }]);
});

it('cán bộ không xem chi tiết qua API của người đăng ký', async () => {
  const { requestId } = await seed('HS-2026-12-00001', '14');
  await get(`/api/requests/${requestId}`, await t.signIn('CB1')).expect(403);
});
