import { describe, expect, it } from 'vitest';
import { query } from '../../src/config/db.js';
import { createAuditLog, createBlock, createHold, createRequest } from '../helpers/fixtures.js';
import { useBookingApi } from './booking-api.js';

const t = useBookingApi();
const at = (time) => `2026-12-14T${time}:00+07:00`;
const room = (code) => Number(t.fixture.rooms[code].id);
const staffCookie = () => t.signIn('CB1');
const report = (cookie, body = {}) => t.api.post('/api/incidents').set('Cookie', cookie).send({
  roomId: room('D101'), startsAt: at('07:30'), endsAt: at('11:30'), description: 'Sửa điện', ...body,
});
const seed = (overrides = {}) => createRequest({ roomId: room('D101'), applicantId: t.fixture.accounts.NDK1.id,
  status: 'APPROVED', attendeeCount: 35, startsAt: at('08:00'), endsAt: at('10:00'), ...overrides });
const move = (cookie, id, body = {}) => t.api.post(`/api/impacts/${id}/change-room`).set('Cookie', cookie)
  .send({ version: 2, newRoomId: room('E101'), reason: 'Phòng cũ đang sửa điện', ...body });
const restore = (cookie, id, body = {}) => t.api.post(`/api/incidents/${id}/restore`).set('Cookie', cookie)
  .send({ version: 1, restoreFrom: at('08:00'), restoreTo: at('10:00'), ...body });

describe('ghi nhận sự cố và lọc ảnh hưởng', () => {
  it('tạo sự cố cả khi chưa có hồ sơ, chặn phòng và lọc đúng eventId', async () => {
    const staff = await staffCookie();
    const first = await report(staff).expect(201);
    const second = await report(staff, { roomId: room('E101') }).expect(201);
    expect(first.body.impact).toEqual({ invalidatedHolds: 0, pendingRequestIds: [], approvedRequestIds: [] });
    const result = await t.api.get(`/api/incidents?eventId=${second.body.eventId}`).set('Cookie', staff).expect(200);
    expect(result.body.items).toMatchObject([{ id: second.body.incidentId, status: 'UNRESOLVED', room: { code: 'E101' } }]);
    expect((await query("SELECT id FROM room_block WHERE block_type = 'INCIDENT' AND active")).rowCount).toBe(2);
  });

  it('liên kết sự kiện B10 có sẵn và giới hạn phạm vi cán bộ', async () => {
    const staff = await staffCookie();
    const auditId = await createAuditLog({ actorId: t.fixture.accounts.QTV1.id });
    const { rows } = await query(`INSERT INTO impact_event (room_id, audit_log_id, event_type, impact_starts_at, summary)
      VALUES ($1, $2, 'ROOM_CHANGE', $3, 'Tạm ngưng') RETURNING id`, [room('D101'), auditId, at('07:30')]);
    const approved = await seed();
    const response = await report(staff, { eventId: Number(rows[0].id) }).expect(201);
    expect(response.body.impact.approvedRequestIds).toEqual([Number(approved.requestId)]);
    expect((await query('SELECT id, incident_id FROM impact_event')).rows)
      .toEqual([{ id: rows[0].id, incident_id: String(response.body.incidentId) }]);
    const impacts = await t.api.get(`/api/impacts?eventId=${response.body.eventId}`).set('Cookie', staff).expect(200);
    expect(impacts.body.items).toMatchObject([{ requestId: Number(approved.requestId), room: { code: 'D101' } }]);
    await query('UPDATE management_scope SET building_id = $1 WHERE staff_id = $2',
      [t.fixture.base.buildingIds.E, t.fixture.accounts.CB1.id]);
    await report(staff).expect(403);
    await t.api.get(`/api/impacts?eventId=${response.body.eventId}`).set('Cookie', staff).expect(200, { items: [] });
    await report(staff, { roomId: room('E101'), description: '   ' }).expect(400);
    await report(staff, { roomId: room('E101'), endsAt: at('07:30') }).expect(400);
  });
});

describe('TC-23: đổi phòng do sự cố', () => {
  it('chuyển lượt hiện có sang phòng mới, giữ hồ sơ đã duyệt và gửi email', async () => {
    const staff = await staffCookie();
    const { requestId, bookingId } = await seed();
    await report(staff).expect(201);
    await createHold({ roomId: room('E101'), applicantId: t.fixture.accounts.NDK2.id,
      startsAt: at('08:00'), endsAt: at('10:00'), holdExpiresAt: new Date(t.fixture.clock.now().getTime() - 1) });
    const result = await move(staff, requestId).expect(200);
    expect(result.body).toEqual({ id: Number(requestId), status: 'APPROVED', currentRoomId: room('E101'), version: 3 });
    expect((await query('SELECT id, status, room_id FROM room_booking ORDER BY id')).rows).toEqual([
      { id: bookingId, status: 'APPROVED', room_id: String(room('E101')) },
      { id: String(Number(bookingId) + 1), status: 'EXPIRED', room_id: String(room('E101')) },
    ]);
    expect((await query('SELECT initial_room_id, current_room_id FROM booking_request')).rows[0])
      .toEqual({ initial_room_id: String(room('D101')), current_room_id: String(room('E101')) });
    expect((await query('SELECT status, resolution FROM request_impact')).rows).toEqual([{ status: 'RESOLVED', resolution: 'ROOM_CHANGED' }]);
    expect((await query("SELECT content FROM email_outbox WHERE kind = 'ROOM_CHANGED'")).rows).toMatchObject([
      { content: { oldRoomCode: 'D101', newRoomCode: 'E101', reason: 'Phòng cũ đang sửa điện' } },
    ]);
    const { body: detail } = await t.api.get(`/api/requests/${requestId}`).set('Cookie', t.cookie).expect(200);
    expect(detail.timeline).toMatchObject([{ action: 'ROOM_CHANGE', oldRoom: { code: 'D101' }, newRoom: { code: 'E101' } }]);
  });

  it('giữ nguyên hồ sơ và ảnh hưởng khi phòng thay thế bận hoặc dữ liệu sai', async () => {
    const staff = await staffCookie();
    const { requestId } = await seed();
    await report(staff).expect(201);
    await createBlock({ roomId: room('E101'), startsAt: at('10:00'), endsAt: at('11:00') });
    expect((await move(staff, requestId).expect(409)).body.error.details.reason).toBe('ROOM_BUSY');
    await move(staff, requestId, { reason: '' }).expect(400);
    expect((await move(staff, requestId, { version: 1 }).expect(409)).body.error.code).toBe('STALE_VERSION');
    expect((await query('SELECT current_room_id FROM booking_request')).rows[0].current_room_id).toBe(String(room('D101')));
    expect((await query('SELECT status FROM request_impact')).rows).toEqual([{ status: 'MONITORING' }]);
  });
});

describe('khôi phục phòng', () => {
  it('mở đúng khoảng đóng, gửi email khôi phục và giữ phần còn lại bị chặn', async () => {
    const staff = await staffCookie();
    const { requestId } = await seed();
    const { body } = await report(staff).expect(201);
    const done = await restore(staff, body.incidentId).expect(200);
    expect(done.body).toMatchObject({ status: 'UNRESOLVED', version: 2,
      results: [{ requestId: Number(requestId), resolution: 'RESTORED' }] });
    const { rows } = await query(`SELECT count(*)::int AS blocks,
      bool_or(tstzrange(starts_at, ends_at, '[]') && tstzrange($1, $2, '[]')) AS overlaps
      FROM room_block WHERE active AND incident_id = $3`, [at('08:00'), at('10:00'), body.incidentId]);
    expect(rows).toEqual([{ blocks: 2, overlaps: false }]);
    expect((await query("SELECT content FROM email_outbox WHERE kind = 'RESTORED'")).rows).toMatchObject([
      { content: { roomCode: 'D101', restoredFrom: '2026-12-14T01:00:00.000Z', restoredTo: '2026-12-14T03:00:00.000Z' } },
    ]);
  });

  it('giữ theo dõi nếu còn lịch bận và khôi phục được sự cố không có hồ sơ', async () => {
    const staff = await staffCookie();
    const { requestId } = await seed();
    const { body } = await report(staff).expect(201);
    await createBlock({ roomId: room('D101'), startsAt: at('09:00'), endsAt: at('11:00') });
    const blocked = await restore(staff, body.incidentId).expect(200);
    expect(blocked.body.results).toEqual([{ requestId: Number(requestId), resolution: 'MONITORING' }]);
    expect((await query("SELECT id FROM email_outbox WHERE kind = 'RESTORED'")).rowCount).toBe(0);
    const empty = await report(staff, { roomId: room('F101') }).expect(201);
    expect((await restore(staff, empty.body.incidentId).expect(200)).body.results).toEqual([]);
  });

  it('kết thúc cả hai ảnh hưởng khi gỡ chặn cuối và gửi đúng một email', async () => {
    const staff = await staffCookie();
    const { requestId } = await seed();
    const { body: first } = await report(staff).expect(201);
    const { body: second } = await report(staff, { description: 'Sửa cửa' }).expect(201);

    const { body: monitored } = await restore(staff, first.incidentId).expect(200);
    expect(monitored.results).toEqual([{ requestId: Number(requestId), resolution: 'MONITORING' }]);
    expect((await query("SELECT id FROM email_outbox WHERE kind = 'RESTORED'")).rowCount).toBe(0);

    const { body: done } = await restore(staff, second.incidentId).expect(200);
    expect(done.results).toEqual([{ requestId: Number(requestId), resolution: 'RESTORED' }]);
    const { body: detail } = await t.api.get(`/api/requests/${requestId}`).set('Cookie', t.cookie).expect(200);
    expect(detail).toMatchObject({ status: 'APPROVED', needsManualHandling: false });
    expect(detail.impacts).toHaveLength(2);
    expect(detail.impacts).toMatchObject([
      { status: 'RESOLVED', resolution: 'RESTORED' },
      { status: 'RESOLVED', resolution: 'RESTORED' },
    ]);

    const repeated = await restore(staff, second.incidentId, { version: done.version }).expect(200);
    expect(repeated.body.results).toEqual([]);
    expect((await query("SELECT recipient, content FROM email_outbox WHERE kind = 'RESTORED'")).rows).toMatchObject([
      { recipient: t.fixture.accounts.NDK1.email, content: { requestCode: detail.code, roomCode: 'D101' } },
    ]);
  });

  it('kiểm tra lại được hồ sơ còn cờ từ lần khôi phục trước', async () => {
    const staff = await staffCookie();
    const { requestId } = await seed();
    const { body: first } = await report(staff).expect(201);
    const { body: second } = await report(staff, { description: 'Sửa cửa' }).expect(201);

    // Mô phỏng dữ liệu cũ: cả hai khoảng đã mở, chỉ ảnh hưởng của sự cố cuối được kết thúc.
    await query('UPDATE room_block SET active = false WHERE incident_id = ANY($1::bigint[])',
      [[first.incidentId, second.incidentId]]);
    await query("UPDATE incident SET status = 'RESOLVED', resolved_at = now(), version = 2 WHERE id = ANY($1::bigint[])",
      [[first.incidentId, second.incidentId]]);
    await query(`UPDATE request_impact SET status = 'RESOLVED', resolved_at = now(), resolution = 'RESTORED'
      WHERE request_id = $1 AND event_id = $2`, [requestId, second.eventId]);

    const { body } = await restore(staff, second.incidentId, { version: 2 }).expect(200);
    expect(body.results).toEqual([{ requestId: Number(requestId), resolution: 'RESTORED' }]);
    const { body: detail } = await t.api.get(`/api/requests/${requestId}`).set('Cookie', t.cookie).expect(200);
    expect(detail.needsManualHandling).toBe(false);
    expect((await query("SELECT id FROM email_outbox WHERE kind = 'RESTORED'")).rowCount).toBe(1);
  });

  it('giữ lại ảnh hưởng chưa liên kết với sự cố', async () => {
    const staff = await staffCookie();
    const { requestId } = await seed();
    const { body: incident } = await report(staff).expect(201);
    const auditId = await createAuditLog({ actorId: t.fixture.accounts.QTV1.id });
    const { rows: [event] } = await query(`INSERT INTO impact_event (room_id, audit_log_id, event_type, impact_starts_at, summary)
      VALUES ($1, $2, 'ROOM_CHANGE', $3, 'Cần kiểm tra lại dữ liệu phòng') RETURNING id`, [room('D101'), auditId, at('08:00')]);
    await query("INSERT INTO request_impact (request_id, event_id, status) VALUES ($1, $2, 'MONITORING')", [requestId, event.id]);

    const { body } = await restore(staff, incident.incidentId).expect(200);
    expect(body.results).toEqual([{ requestId: Number(requestId), resolution: 'MONITORING' }]);
    const { rows } = await query('SELECT event_id, status FROM request_impact WHERE request_id = $1 ORDER BY event_id', [requestId]);
    expect(rows).toEqual([
      { event_id: String(incident.eventId), status: 'RESOLVED' },
      { event_id: event.id, status: 'MONITORING' },
    ]);
    expect((await query("SELECT id FROM email_outbox WHERE kind = 'RESTORED'")).rowCount).toBe(0);
  });
});

describe('sự cố giữ mở khi còn khoảng chặn', () => {
  const state = async (staff) => (await t.api.get('/api/incidents').set('Cookie', staff).expect(200)).body.items[0];
  const activeBlocks = async () => (await query('SELECT starts_at, ends_at FROM room_block WHERE active')).rows;
  const whole = { restoreFrom: at('07:30'), restoreTo: at('11:30') };

  it('khôi phục một phần thì vẫn chưa khắc phục, gỡ hết mới đóng', async () => {
    const staff = await staffCookie();
    const { body } = await report(staff).expect(201);
    const partial = await restore(staff, body.incidentId).expect(200);
    expect(partial.body).toMatchObject({ status: 'UNRESOLVED', version: 2 });
    expect(await state(staff)).toMatchObject({ status: 'UNRESOLVED', resolvedAt: null, version: 2 });
    const done = await restore(staff, body.incidentId, { version: 2, ...whole }).expect(200);
    expect(done.body).toMatchObject({ status: 'RESOLVED', version: 3 });
    expect((await state(staff)).resolvedAt).not.toBeNull();
    expect(await activeBlocks()).toEqual([]);
  });

  it('khôi phục đoạn cuối rồi đoạn đầu theo giờ API trả về thì không sót khoảng chặn', async () => {
    const staff = await staffCookie();
    const { body } = await report(staff).expect(201);
    await restore(staff, body.incidentId, { restoreFrom: at('10:00'), restoreTo: at('11:30') }).expect(200);
    const [rest] = await activeBlocks();
    const done = await restore(staff, body.incidentId,
      { version: 2, restoreFrom: rest.starts_at.toISOString(), restoreTo: rest.ends_at.toISOString() }).expect(200);
    expect(done.body.status).toBe('RESOLVED');
    expect(await activeBlocks()).toEqual([]);
  });
});
