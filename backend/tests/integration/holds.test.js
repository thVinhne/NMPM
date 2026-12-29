import { describe, expect, it } from 'vitest';
import { query } from '../../src/config/db.js';
import { runConcurrently } from '../helpers/clock.js';
import { createBlock, createCoverage, createHold as seedHold } from '../helpers/fixtures.js';
import { useBookingApi } from './booking-api.js';

const t = useBookingApi();

function patch(id, body, cookie = t.cookie) {
  return t.api.patch(`/api/holds/${id}`).set('Cookie', cookie).send(body);
}

describe('giữ chỗ tạm', () => {
  it('lưu thiết bị, hạn theo cấu hình và nhật ký cùng giao dịch', async () => {
    const { body, headers } = await t.hold().set('x-correlation-id', 'preview-123').expect(201);
    expect(body).toMatchObject({ status: 'TEMP_HOLD', version: 1, holdExpiresAt: '2026-12-07T01:15:00.000Z' });
    expect((await query('SELECT booking_id, quantity FROM hold_equipment')).rows).toEqual([
      { booking_id: String(body.id), quantity: 1 },
    ]);
    expect((await query('SELECT action, correlation_id FROM audit_log WHERE object_type = $1', ['HOLD'])).rows)
      .toEqual([{ action: 'HOLD_CREATE', correlation_id: headers['x-correlation-id'] }]);
    await query("UPDATE app_config SET value_minutes = 20 WHERE key = 'HOLD_MINUTES'");
    const next = await t.hold({ roomId: Number(t.fixture.rooms.E101.id) }).expect(201);
    expect(next.body.holdExpiresAt).toBe('2026-12-07T01:20:00.000Z');
    expect((await query('SELECT hold_expires_at FROM room_booking WHERE id = $1', [body.id])).rows[0].hold_expires_at)
      .toEqual(new Date(body.holdExpiresAt));
  });

  it('trả lỗi thời gian, thiếu lịch hoặc không phù hợp và không ghi lượt mới', async () => {
    const short = await t.hold({ endsAt: '2026-12-14T08:30:00+07:00' }).expect(400);
    expect(short.body.error.details).toEqual({ field: 'endsAt', code: 'DURATION_TOO_SHORT' });
    await createCoverage(t.fixture.rooms.D101.id, '2026-12-14', { examComplete: false });
    expect((await t.hold().expect(422)).body.error.code).toBe('UNDETERMINED');
    expect((await t.hold({ attendeeCount: 500 }).expect(409)).body.error.details.reason).toBe('ROOM_UNSUITABLE');
    const equipment = [{ equipmentId: Number(t.fixture.equipment.mic.id), quantity: 3 }];
    expect((await t.hold({ equipment }).expect(409)).body.error.details.reason).toBe('ROOM_UNSUITABLE');
    expect((await query('SELECT id FROM room_booking')).rowCount).toBe(0);
  });

  it('thu hồi lượt quá hạn trước khi giữ lại phòng đó', async () => {
    const previous = await seedHold({ ...t.holdData(), applicantId: t.fixture.accounts.NDK2.id,
      holdExpiresAt: new Date(t.fixture.clock.now().getTime() - 1) });
    await t.hold().expect(201);
    const { rows } = await query('SELECT status, ended_at FROM room_booking WHERE id = $1', [previous.id]);
    expect(rows).toEqual([{ status: 'EXPIRED', ended_at: t.fixture.clock.now() }]);
  });

  it('đổi khung giờ trên cùng lượt, giữ hạn và từ chối cập nhật cũ', async () => {
    const { body: hold } = await t.hold().expect(201);
    const { body: after } = await patch(hold.id, { version: 1, startsAt: '2026-12-14T08:30:00+07:00' }).expect(200);
    expect(after).toMatchObject({ id: hold.id, version: 2, holdExpiresAt: hold.holdExpiresAt });
    expect((await patch(hold.id, { version: 1, attendeeCount: 36 }).expect(409)).body.error.code).toBe('STALE_VERSION');
    await createBlock({ ...t.holdData({ roomId: t.fixture.rooms.E101.id }) });
    const busy = await patch(hold.id, { version: 2, roomId: Number(t.fixture.rooms.E101.id) }).expect(409);
    expect(busy.body.error.details.reason).toBe('ROOM_BUSY');
    const { rows } = await query('SELECT room_id, created_at, hold_expires_at FROM room_booking WHERE id = $1', [hold.id]);
    expect(rows).toEqual([{ room_id: String(hold.roomId), created_at: t.fixture.clock.now(), hold_expires_at: new Date(hold.holdExpiresAt) }]);
  });

  it('dùng ngày tạo khi đổi qua nửa đêm và giữ biên hết hạn', async () => {
    t.fixture.clock.set('2026-12-07T23:55:00+07:00');
    const { body: hold } = await t.hold().expect(201);
    t.fixture.clock.set('2026-12-08T00:05:00+07:00');
    await patch(hold.id, { version: 1, roomId: Number(t.fixture.rooms.E101.id) }).expect(200);
    t.fixture.clock.set(hold.holdExpiresAt);
    await patch(hold.id, { version: 2, attendeeCount: 36 }).expect(200);
    t.fixture.clock.advance(1);
    expect((await patch(hold.id, { version: 3, attendeeCount: 37 }).expect(409)).body.error.details.reason).toBe('HOLD_EXPIRED');
  });

  it('chỉ người sở hữu được đổi hoặc hủy, hủy lặp trả 204', async () => {
    const { body: hold } = await t.hold().expect(201);
    const other = await t.signIn('NDK2');
    await patch(hold.id, { version: 1, attendeeCount: 36 }, other).expect(403);
    const remove = (cookie) => t.api.delete(`/api/holds/${hold.id}`).set('Cookie', cookie);
    await remove(other).expect(403);
    await remove(t.cookie).expect(204);
    await remove(t.cookie).expect(204);
    expect((await query('SELECT status FROM room_booking')).rows).toEqual([{ status: 'RELEASED' }]);
    expect((await query("SELECT id FROM audit_log WHERE action = 'HOLD_RELEASE'")).rowCount).toBe(1);
  });
});

describe('TC-10: hai người giữ cùng phòng', () => {
  it('chỉ cấp đúng một chỗ giữ khi gửi đồng thời', async () => {
    const other = await t.signIn('NDK2');
    const input = { roomId: Number(t.fixture.rooms.F101.id) };
    const outcomes = await runConcurrently([() => t.hold(input), () => t.hold(input, other)]);
    expect(outcomes.map(({ value }) => value?.status).sort()).toEqual([201, 409]);
    expect(outcomes.find(({ value }) => value.status === 409).value.body.error.details.reason).toBe('ROOM_BUSY');
    expect((await query("SELECT id FROM room_booking WHERE status = 'TEMP_HOLD'")).rowCount).toBe(1);
  });
});

describe('mỗi người chỉ giữ một phòng', () => {
  const room = (code) => ({ roomId: Number(t.fixture.rooms[code].id) });
  const bookings = async () => (await query('SELECT id, status FROM room_booking ORDER BY id')).rows
    .map(({ id, status }) => [Number(id), status]);

  it('giữ phòng mới thì nhả chỗ giữ tạm cũ và ghi nhật ký', async () => {
    const { body: first } = await t.hold().expect(201);
    const { body: second } = await t.hold(room('E101')).expect(201);
    expect(await bookings()).toEqual([[first.id, 'RELEASED'], [second.id, 'TEMP_HOLD']]);
    expect((await query("SELECT object_id FROM audit_log WHERE action = 'HOLD_RELEASE'")).rows)
      .toEqual([{ object_id: String(first.id) }]);
  });

  it('giữ lại chính phòng đang giữ với khung giờ chồng lên vẫn được', async () => {
    await t.hold().expect(201);
    await t.hold({ startsAt: '2026-12-14T09:00:00+07:00', endsAt: '2026-12-14T11:00:00+07:00' }).expect(201);
  });

  it('giữ phòng mới thất bại thì chỗ cũ còn nguyên', async () => {
    const { body: first } = await t.hold().expect(201);
    await createBlock({ ...t.holdData(room('E101')) });
    await t.hold(room('E101')).expect(409);
    expect(await bookings()).toEqual([[first.id, 'TEMP_HOLD']]);
  });

  it('không nhả chỗ đã gửi thành hồ sơ hay chỗ giữ của người khác', async () => {
    const { body: mine } = await t.hold().expect(201);
    await t.api.post('/api/requests').set('Cookie', t.cookie).send({ operationId: crypto.randomUUID(),
      holdId: mine.id, unitName: 'Khoa', activityName: 'Họp', purpose: 'Sinh hoạt' }).expect(201);
    const { body: theirs } = await t.hold(room('F101'), await t.signIn('NDK2')).expect(201);
    const { body: next } = await t.hold(room('E101')).expect(201);
    expect(await bookings()).toEqual([[mine.id, 'REQUEST_HOLD'], [theirs.id, 'TEMP_HOLD'], [next.id, 'TEMP_HOLD']]);
  });

  it('hai yêu cầu giữ hai phòng cùng lúc chỉ còn một chỗ giữ', async () => {
    for (let round = 0; round < 5; round++) {
      const outcomes = await runConcurrently([() => t.hold(room('D101')), () => t.hold(room('E101'))]);
      expect(outcomes.map(({ value }) => value?.status)).toEqual([201, 201]);
      expect((await query("SELECT id FROM room_booking WHERE status = 'TEMP_HOLD'")).rowCount).toBe(1);
    }
  });
});
