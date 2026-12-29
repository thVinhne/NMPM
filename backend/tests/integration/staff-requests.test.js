import { describe, expect, it } from 'vitest';
import { query } from '../../src/config/db.js';
import { runConcurrently } from '../helpers/clock.js';
import { createCoverage, createHold, createRequest, createSchedule } from '../helpers/fixtures.js';
import { useBookingApi } from './booking-api.js';

const t = useBookingApi();
const at = (time, date = '2026-12-14') => `${date}T${time}:00+07:00`;
const room = (code) => Number(t.fixture.rooms[code].id);
const signIn = () => t.signIn('CB1');

function seed(overrides = {}) {
  return createRequest({
    roomId: room('D101'), applicantId: t.fixture.accounts.NDK1.id,
    startsAt: at('10:00'), endsAt: at('11:30'), attendeeCount: 35, ...overrides,
  });
}

function staffGet(cookie, suffix = '') {
  return t.api.get(`/api/staff/requests${suffix}`).set('Cookie', cookie);
}

function action(cookie, requestId, name, body) {
  return t.api.post(`/api/staff/requests/${requestId}/${name}`).set('Cookie', cookie).send(body);
}

function approve(cookie, requestId, roomId = room('D101'), version = 1) {
  return action(cookie, requestId, 'approve', { roomId, version });
}

function reject(cookie, requestId, overrides = {}) {
  return action(cookie, requestId, 'reject', { version: 1, reasonType: 'OTHER', reason: 'Không đủ hồ sơ', ...overrides });
}

async function impact(cookie, requestRoomId) {
  return t.api.post('/api/incidents').set('Cookie', cookie).send({
    roomId: requestRoomId, startsAt: at('10:00'), endsAt: at('11:30'), description: 'Chuyển địa điểm',
  }).expect(201);
}

it('hàng chờ chỉ gồm hồ sơ chờ trong phạm vi, lọc và xếp lần gửi sớm trước', async () => {
  const staff = await signIn();
  const first = await seed({ code: 'HS-D-001' });
  const second = await seed({ code: 'HS-D-002', startsAt: at('08:00'), endsAt: at('09:00') });
  await seed({ roomId: room('E101'), code: 'HS-E-001' });
  await seed({ roomId: room('D101'), status: 'APPROVED', startsAt: at('13:00'), endsAt: at('14:00') });
  await query("UPDATE booking_request SET unit_name = 'CLB Nhạc', activity_name = 'Biểu diễn' WHERE id = $1", [second.requestId]);
  await query('UPDATE management_scope SET building_id = $1 WHERE staff_id = $2',
    [t.fixture.base.buildingIds.D, t.fixture.accounts.CB1.id]);
  const unfiltered = await staffGet(staff).expect(200);
  expect(unfiltered.body.items.map(({ id }) => id)).toEqual([Number(first.requestId), Number(second.requestId)]);
  const filtered = await staffGet(staff, '?query=Bi%E1%BB%83u&unitName=CLB&from=2026-12-14&to=2026-12-14').expect(200);
  expect(filtered.body.items.map(({ code }) => code)).toEqual(['HS-D-002']);
  const detail = await staffGet(staff, `/${second.requestId}`).expect(200);
  expect(detail.body.applicant.email).toBe(t.fixture.accounts.NDK1.email);
  await staffGet(t.cookie).expect(403);
});

describe('TC-17: duyệt hồ sơ', () => {
  it('ghi quyết định, lượt duyệt, nhật ký và email cho người đăng ký', async () => {
    const staff = await signIn();
    const { requestId } = await seed();
    const response = await approve(staff, requestId).expect(200);
    expect(response.body).toEqual({ id: Number(requestId), status: 'APPROVED', currentRoomId: room('D101'), version: 2 });
    expect((await query('SELECT status FROM room_booking')).rows).toEqual([{ status: 'APPROVED' }]);
    expect((await query('SELECT actor_id, action FROM audit_log WHERE request_id = $1', [requestId])).rows)
      .toEqual([{ actor_id: String(t.fixture.accounts.CB1.id), action: 'APPROVE' }]);
    expect((await query('SELECT kind, recipient FROM email_outbox')).rows)
      .toEqual([{ kind: 'APPROVED', recipient: t.fixture.accounts.NDK1.email }]);
  });

  it('duyệt sang phòng khác, hết hạn lượt giữ cũ và kết thúc ảnh hưởng', async () => {
    const staff = await signIn();
    const { requestId, bookingId } = await seed();
    await impact(staff, room('D101'));
    await createHold({ roomId: room('E101'), applicantId: t.fixture.accounts.NDK2.id,
      startsAt: at('10:00'), endsAt: at('11:30'), holdExpiresAt: new Date(t.fixture.clock.now().getTime() - 1) });
    await approve(staff, requestId, room('E101'), 2).expect(200);
    expect((await query('SELECT status, room_id FROM room_booking WHERE id = $1', [bookingId])).rows[0])
      .toEqual({ status: 'APPROVED', room_id: String(room('E101')) });
    expect((await query("SELECT id FROM room_booking WHERE status = 'EXPIRED'")).rowCount).toBe(1);
    expect((await query('SELECT status, resolution FROM request_impact')).rows).toEqual([{ status: 'RESOLVED', resolution: 'APPROVED' }]);
  });
});

describe('TC-18 và TC-19: kiểm tra xung đột trước khi duyệt', () => {
  it('nhận diện lịch thi chạm biên, xếp gợi ý theo sức chứa rồi cấp phòng thay thế', async () => {
    const staff = await signIn();
    const { requestId } = await seed();
    await createSchedule({ roomId: room('D101'), kind: 'EXAM', startsAt: at('08:00'), endsAt: at('10:00') });
    const conflict = await action(staff, requestId, 'conflict-check', { roomId: room('D101') }).expect(200);
    expect(conflict.body).toMatchObject({ result: 'CONFLICT', conflicts: [{ kind: 'EXAM' }] });
    expect(conflict.body.suggestions.map(({ code }) => code)).toEqual(['E101', 'F101', 'G101']);
    expect((await approve(staff, requestId).expect(409)).body.error.details.reason).toBe('ROOM_BUSY');
    expect((await query('SELECT status FROM booking_request')).rows).toEqual([{ status: 'PENDING' }]);
    await approve(staff, requestId, room('E101')).expect(200);
    expect((await query('SELECT initial_room_id, current_room_id FROM booking_request')).rows[0])
      .toEqual({ initial_room_id: String(room('D101')), current_room_id: String(room('E101')) });
  });

  it('thiếu xác nhận lịch trả UNDETERMINED và không thay đổi hồ sơ', async () => {
    const staff = await signIn();
    const { requestId } = await seed();
    await createCoverage(room('D101'), '2026-12-14', { classComplete: false });
    await action(staff, requestId, 'conflict-check', { roomId: room('D101') })
      .expect(200, { result: 'UNDETERMINED', conflicts: [], suggestions: [] });
    expect((await approve(staff, requestId).expect(422)).body.error.code).toBe('UNDETERMINED');
    expect((await query('SELECT status FROM booking_request')).rows).toEqual([{ status: 'PENDING' }]);
  });
});

it('TC-24: giới hạn quyền đối với phòng hiện tại và phòng cấp', async () => {
  const staff = await signIn();
  const first = await seed();
  const second = await seed({ roomId: room('E101') });
  await query('UPDATE management_scope SET building_id = $1 WHERE staff_id = $2',
    [t.fixture.base.buildingIds.E, t.fixture.accounts.CB1.id]);
  await approve(staff, first.requestId, room('E101')).expect(403);
  await approve(staff, second.requestId, room('D101')).expect(403);
  await staffGet(staff, `/${first.requestId}`).expect(403);
  await action(staff, second.requestId, 'conflict-check', { roomId: room('D101') }).expect(403);
  expect((await query("SELECT id FROM booking_request WHERE status <> 'PENDING'")).rowCount).toBe(0);
});

it('từ chối duyệt nếu phiên bản cũ, phòng không đủ sức chứa hoặc đã đến giờ bắt đầu', async () => {
  const staff = await signIn();
  const { requestId } = await seed({ attendeeCount: 60 });
  expect((await approve(staff, requestId, room('D101'), 2).expect(409)).body.error.code).toBe('STALE_VERSION');
  expect((await approve(staff, requestId, room('E101')).expect(409)).body.error.details.reason).toBe('ROOM_UNSUITABLE');
  t.fixture.clock.set(at('10:00'));
  const fresh = await signIn();
  expect((await approve(fresh, requestId).expect(409)).body.error.details.reason).toBe('START_TIME_PASSED');
  await reject(fresh, requestId).expect(200);
});

describe('TC-20 và TC-21: từ chối hồ sơ', () => {
  it('từ chối dữ liệu thiếu lý do hoặc sai loại mà không ghi quyết định', async () => {
    const staff = await signIn();
    const { requestId } = await seed();
    for (const overrides of [{ reason: '' }, { reason: '  ' }, { reason: 'x'.repeat(501) }, { reasonType: 'UNKNOWN' }]) {
      await reject(staff, requestId, overrides).expect(400);
    }
    expect((await query('SELECT status FROM booking_request')).rows).toEqual([{ status: 'PENDING' }]);
    expect((await query('SELECT status FROM room_booking')).rows).toEqual([{ status: 'REQUEST_HOLD' }]);
    expect((await query('SELECT id FROM email_outbox')).rowCount).toBe(0);
    expect((await query("SELECT id FROM audit_log WHERE action = 'REJECT'")).rowCount).toBe(0);
  });

  it('giải phóng phòng, ghi lý do, kết thúc theo dõi và gửi email', async () => {
    const staff = await signIn();
    const { requestId } = await seed();
    await impact(staff, room('D101'));
    await reject(staff, requestId, { version: 2, reasonType: 'INVALID_INFO' }).expect(200,
      { id: Number(requestId), status: 'REJECTED', version: 3 });
    expect((await query('SELECT status, reject_reason_type, reject_reason FROM booking_request')).rows)
      .toEqual([{ status: 'REJECTED', reject_reason_type: 'INVALID_INFO', reject_reason: 'Không đủ hồ sơ' }]);
    expect((await query('SELECT status FROM room_booking')).rows).toEqual([{ status: 'RELEASED' }]);
    expect((await query('SELECT status, resolution FROM request_impact')).rows).toEqual([{ status: 'RESOLVED', resolution: 'REJECTED' }]);
    expect((await query('SELECT kind, recipient, content FROM email_outbox')).rows)
      .toMatchObject([{ kind: 'REJECTED', recipient: t.fixture.accounts.NDK1.email, content: { reasonType: 'INVALID_INFO' } }]);
    expect((await approve(staff, requestId, room('D101'), 3).expect(409)).body.error.details.reason).toBe('REQUEST_NOT_PENDING');
  });
});

describe('duyệt đồng thời', () => {
  async function anotherStaff() {
    const { rows } = await query('SELECT email, password_hash FROM account WHERE id = $1', [t.fixture.accounts.CB1.id]);
    const { rows: created } = await query(`INSERT INTO account (email, password_hash, full_name, phone, role)
      VALUES ('staff-2@example.com', $1, 'Cán bộ 2', '0900000001', 'STAFF') RETURNING id`, [rows[0].password_hash]);
    await query('INSERT INTO management_scope (staff_id, campus_id) VALUES ($1,$2)', [created[0].id, t.fixture.base.campusId]);
    t.fixture.accounts.CB2 = { email: 'staff-2@example.com', password: t.fixture.accounts.CB1.password };
    return t.signIn('CB2');
  }

  it('hai cán bộ cùng duyệt một hồ sơ chỉ có một quyết định được lưu', async () => {
    const first = await signIn();
    const second = await anotherStaff();
    const { requestId } = await seed();
    const responses = await runConcurrently([() => approve(first, requestId), () => approve(second, requestId)]);
    expect(responses.map(({ value }) => value?.status).sort()).toEqual([200, 409]);
    expect((await query("SELECT id FROM email_outbox WHERE kind = 'APPROVED'")).rowCount).toBe(1);
  });

  it('hai hồ sơ duyệt sang cùng phòng thay thế chỉ có một hồ sơ lấy được phòng', async () => {
    const first = await signIn();
    const second = await anotherStaff();
    const one = await seed();
    const two = await seed({ roomId: room('F101') });
    const responses = await runConcurrently([
      () => approve(first, one.requestId, room('E101')), () => approve(second, two.requestId, room('E101')),
    ]);
    expect(responses.map(({ value }) => value?.status).sort()).toEqual([200, 409]);
    expect(responses.find(({ value }) => value?.status === 409).value.body.error.details.reason).toBe('ROOM_BUSY');
    expect((await query("SELECT id FROM room_booking WHERE status = 'APPROVED' AND room_id = $1", [room('E101')])).rowCount).toBe(1);
  });
});
