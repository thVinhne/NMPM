import { describe, expect, it } from 'vitest';
import { query } from '../../src/config/db.js';
import { runConcurrently } from '../helpers/clock.js';
import { createAuditLog, createRequest } from '../helpers/fixtures.js';
import { useBookingApi } from './booking-api.js';

const t = useBookingApi();

function seed(status) {
  return createRequest({
    status, roomId: t.fixture.rooms.D101.id, applicantId: t.fixture.accounts.NDK1.id,
    startsAt: '2026-12-14T08:00:00+07:00', endsAt: '2026-12-14T10:00:00+07:00',
  });
}

function cancel(id, patch = {}, cookie = t.cookie) {
  return t.api.post(`/api/requests/${id}/cancel`).set('Cookie', cookie).send({ version: 1, ...patch });
}

describe('TC-15: hủy hồ sơ Chờ xử lý', () => {
  it('giải phóng lượt, kết thúc ảnh hưởng và gửi email đúng một lần', async () => {
    const { requestId } = await seed('PENDING');
    const auditId = await createAuditLog({ requestId });
    const { rows: events } = await query(`INSERT INTO impact_event (room_id, event_type, audit_log_id, impact_starts_at, summary)
      VALUES ($1, 'ROOM_CHANGE', $2, $3, 'Đóng phòng') RETURNING id`, [t.fixture.rooms.D101.id, auditId, t.fixture.clock.now()]);
    await query("INSERT INTO request_impact (event_id, request_id, status) VALUES ($1,$2,'MONITORING')", [events[0].id, requestId]);

    const responses = await runConcurrently([
      () => cancel(requestId, { reason: 'Đổi lịch' }).expect(200),
      () => cancel(requestId, { reason: 'Đổi lịch' }).expect(200),
    ]);
    for (const { value } of responses) {
      expect(value?.body).toEqual({ id: Number(requestId), status: 'CANCELLED', version: 2 });
    }
    expect((await query('SELECT status FROM room_booking')).rows).toEqual([{ status: 'RELEASED' }]);
    expect((await query('SELECT status, resolution FROM request_impact')).rows).toEqual([{ status: 'RESOLVED', resolution: 'CANCELLED' }]);
    expect((await query("SELECT reason FROM audit_log WHERE action = 'CANCEL'")).rows).toEqual([{ reason: 'Đổi lịch' }]);
    expect((await query('SELECT kind FROM email_outbox')).rows).toEqual([{ kind: 'CANCELLED' }]);
  });
});

describe('TC-16: hủy hồ sơ Đã duyệt', () => {
  it('từ chối dưới 24 giờ và cho phép khi đúng 24 giờ', async () => {
    const { requestId } = await seed('APPROVED');
    t.fixture.clock.set('2026-12-13T09:00:00+07:00');
    t.cookie = await t.signIn('NDK1');
    expect((await cancel(requestId).expect(403)).body.error.details.reason).toBe('CANCEL_WINDOW_CLOSED');
    expect((await query('SELECT status FROM booking_request')).rows).toEqual([{ status: 'APPROVED' }]);
    expect((await query('SELECT status FROM room_booking')).rows).toEqual([{ status: 'APPROVED' }]);
    expect((await query('SELECT id FROM email_outbox')).rowCount).toBe(0);
    expect((await query("SELECT id FROM audit_log WHERE action = 'CANCEL'")).rowCount).toBe(0);
    t.fixture.clock.set('2026-12-13T08:00:00+07:00');
    t.cookie = await t.signIn('NDK1');
    await cancel(requestId).expect(200);
  });

  it('bảo vệ chủ sở hữu, phiên bản và trạng thái hồ sơ', async () => {
    const { requestId } = await seed('REJECTED');
    await cancel(requestId, {}, await t.signIn('NDK2')).expect(403);
    expect((await cancel(requestId, { version: 2 }).expect(409)).body.error.code).toBe('STALE_VERSION');
    expect((await cancel(requestId).expect(409)).body.error.details.reason).toBe('REQUEST_NOT_CANCELLABLE');
  });
});
