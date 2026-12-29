import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { query } from '../../src/config/db.js';
import { runConcurrently } from '../helpers/clock.js';
import { createCoverage, createSchedule } from '../helpers/fixtures.js';
import { useBookingApi } from './booking-api.js';

const t = useBookingApi();
const input = (holdId, overrides = {}) => ({
  holdId, operationId: randomUUID(), unitName: 'CLB', activityName: 'Họp nhóm', purpose: 'Lập kế hoạch', ...overrides,
});
const submit = (body, cookie = t.cookie) => t.api.post('/api/requests').set('Cookie', cookie).send(body);

describe('TC-12: gửi hồ sơ', () => {
  it('tạo hồ sơ, sao chép thiết bị, chuyển lượt giữ, ghi nhật ký và email', async () => {
    const { body: hold } = await t.hold().expect(201);
    const { body } = await submit(input(hold.id)).expect(201);
    expect(body).toEqual({ id: expect.any(Number), code: 'HS-2026-12-00001', status: 'PENDING', version: 1 });
    expect((await query('SELECT id, request_id, status FROM room_booking')).rows).toEqual([
      { id: String(hold.id), request_id: String(body.id), status: 'REQUEST_HOLD' },
    ]);
    expect((await query('SELECT initial_room_id = current_room_id AS same_room FROM booking_request')).rows[0].same_room).toBe(true);
    expect((await query('SELECT request_id, quantity FROM request_equipment')).rows).toEqual([{ request_id: String(body.id), quantity: 1 }]);
    expect((await query('SELECT action FROM audit_log WHERE request_id = $1', [body.id])).rows).toEqual([{ action: 'SUBMIT' }]);
    expect((await query('SELECT kind, recipient, content FROM email_outbox')).rows).toMatchObject([{
      kind: 'RECEIVED', recipient: t.fixture.accounts.NDK1.email, content: { requestCode: body.code, roomCode: 'D101' },
    }]);
  });

  it('dùng ngày tạo giữ chỗ khi gửi sau nửa đêm', async () => {
    t.fixture.clock.set('2026-12-07T23:55:00+07:00');
    const { body: hold } = await t.hold().expect(201);
    t.fixture.clock.set('2026-12-08T00:05:00+07:00');
    await submit(input(hold.id)).expect(201);
  });

  it.each([
    ['2026-12-31T16:59:00Z', 'HS-2026-12-00001'],
    ['2026-12-31T18:00:00Z', 'HS-2027-01-00001'],
  ])('cấp mã theo tháng Việt Nam tại %s', async (now, code) => {
    t.fixture.clock.set(now);
    t.cookie = await t.signIn('NDK1');
    await createCoverage(t.fixture.rooms.D101.id, '2027-01-08');
    const { body: hold } = await t.hold({ startsAt: '2027-01-08T08:00:00+07:00', endsAt: '2027-01-08T10:00:00+07:00' }).expect(201);
    expect((await submit(input(hold.id)).expect(201)).body.code).toBe(code);
  });

  it('quay lui lượt đặt, nhật ký và bộ đếm khi ghi outbox lỗi', async () => {
    const { body: hold } = await t.hold().expect(201);
    await query("ALTER TABLE email_outbox ADD CONSTRAINT test_fail_received CHECK (kind <> 'RECEIVED') NOT VALID");
    try {
      await submit(input(hold.id)).expect(500);
    } finally {
      await query('ALTER TABLE email_outbox DROP CONSTRAINT test_fail_received');
    }
    expect((await query('SELECT id FROM booking_request')).rowCount).toBe(0);
    expect((await query('SELECT month FROM request_counter')).rowCount).toBe(0);
    expect((await query('SELECT status, request_id FROM room_booking')).rows).toEqual([{ status: 'TEMP_HOLD', request_id: null }]);
    expect((await submit(input(hold.id)).expect(201)).body.code).toBe('HS-2026-12-00001');
  });
});

describe('TC-11: lượt giữ không đủ điều kiện gửi', () => {
  it('lưu EXPIRED khi gửi sau hạn và không tạo hồ sơ', async () => {
    const { body: hold } = await t.hold().expect(201);
    t.fixture.clock.set(new Date(Date.parse(hold.holdExpiresAt) + 1));
    expect((await submit(input(hold.id)).expect(409)).body.error.details.reason).toBe('HOLD_EXPIRED');
    expect((await query('SELECT status FROM room_booking')).rows).toEqual([{ status: 'EXPIRED' }]);
    expect((await query('SELECT id FROM booking_request')).rowCount).toBe(0);
  });

  it('từ chối lượt của người khác, lượt đã vô hiệu và dữ liệu sai', async () => {
    const { body: hold } = await t.hold().expect(201);
    await submit(input(hold.id), await t.signIn('NDK2')).expect(403);
    for (const values of [{ activityName: '   ' }, { activityName: 'x'.repeat(101) },
      { purpose: 'x'.repeat(501) }, { operationId: 'invalid' }]) {
      await submit(input(hold.id, values)).expect(400);
    }
    await query("UPDATE room_booking SET status = 'INVALIDATED' WHERE id = $1", [hold.id]);
    await submit(input(hold.id)).expect(409);
  });

  it('kiểm tra lại khi lịch thay đổi sau lúc giữ phòng', async () => {
    const { body: hold } = await t.hold().expect(201);
    await createSchedule({ roomId: hold.roomId, kind: 'EXAM',
      startsAt: '2026-12-14T10:00:00+07:00', endsAt: '2026-12-14T11:00:00+07:00' });
    expect((await submit(input(hold.id)).expect(409)).body.error.details.reason).toBe('ROOM_BUSY');
    expect((await query('SELECT status FROM room_booking')).rows).toEqual([{ status: 'INVALIDATED' }]);
    expect((await query('SELECT id FROM booking_request')).rowCount).toBe(0);
  });
});

describe('TC-13: gửi lặp và xử lý đồng thời', () => {
  it('gửi song song cùng mã thao tác chỉ tạo một hồ sơ và một email', async () => {
    const { body: hold } = await t.hold().expect(201);
    const body = input(hold.id);
    const settled = await runConcurrently([() => submit(body), () => submit({ ...body, purpose: ` ${body.purpose} ` })]);
    const responses = settled.map(({ value }) => value);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 201]);
    expect(responses[0].body).toEqual(responses[1].body);
    expect((await query('SELECT id FROM email_outbox')).rowCount).toBe(1);
    expect((await submit({ ...body, purpose: 'Mục đích mới' }).expect(409)).body.error.details.reason).toBe('OPERATION_REUSED');
    await submit(body, await t.signIn('NDK2')).expect(403);
  });

  it('hai người gửi hồ sơ cùng tháng nhận hai số khác nhau', async () => {
    const other = await t.signIn('NDK2');
    const first = await t.hold().expect(201);
    const second = await t.hold({ roomId: Number(t.fixture.rooms.E101.id) }, other).expect(201);
    const settled = await runConcurrently([
      () => submit(input(first.body.id)).expect(201), () => submit(input(second.body.id), other).expect(201),
    ]);
    expect(settled.map(({ value }) => value?.body.code).sort()).toEqual(['HS-2026-12-00001', 'HS-2026-12-00002']);
  });
});
