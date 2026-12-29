import { beforeEach, describe, expect, it } from 'vitest';
import { admin, asRole, buildingId, clock, db } from './platform-setup.js';
import {
  createAccount, createCoverage, createEquipment, createHold, createRequest, createRoom, setRoomEquipment,
} from '../helpers/fixtures.js';

const startsAt = '2026-12-22T01:00:00Z';
const endsAt = '2026-12-22T02:00:00Z';
const zero = { invalidatedHolds: 0, pending: 0, approved: 0 };
const oneApproved = { ...zero, approved: 1 };
const preview = '/api/impact-preview';
let roomId, applicantId;
const exam = () => ({ roomId, kind: 'EXAM', content: 'Thi cuối kỳ', startsAt, endsAt });
const request = (changes = {}) => createRequest({ roomId, applicantId, startsAt, endsAt, status: 'APPROVED', ...changes });
const update = changes => admin.patch('/api/rooms/' + roomId).send({ version: 1, ...changes });

beforeEach(async () => {
  roomId = Number((await createRoom({ buildingId })).id);
  applicantId = (await createAccount()).id;
});

it('previews without writing, then links the event, audit, monitoring record and warning', async () => {
  const { requestId } = await request();
  const payload = { kind: 'SCHEDULE', roomId, startsAt, endsAt };
  await (await asRole('STAFF')).post(preview).send(payload).expect(403);
  await admin.post(preview).send({ ...payload, endsAt: startsAt }).expect(400);
  const before = (await db.query('SELECT count(*) FROM audit_log')).rows;
  await admin.post(preview).send(payload).expect(200, oneApproved);
  expect((await db.query('SELECT count(*) FROM audit_log')).rows).toEqual(before);
  for (const table of ['impact_event', 'request_impact', 'email_outbox', 'class_exam_schedule']) {
    expect((await db.query('SELECT * FROM ' + table)).rowCount).toBe(0);
  }
  const { body } = await admin.post('/api/schedules').send({ ...exam(), confirmedImpact: oneApproved }).expect(201);
  expect(body.impactEventId).toBeTypeOf('number');
  const { rows } = await db.query(`SELECT e.id, e.event_type, a.object_id, i.status, i.request_id, m.kind
    FROM impact_event e JOIN audit_log a ON a.id=e.audit_log_id
    JOIN request_impact i ON i.event_id=e.id
    JOIN email_outbox m ON m.audit_log_id=a.id AND m.request_id=i.request_id`);
  expect(rows).toEqual([{ id: String(body.impactEventId), event_type: 'SCHEDULE_CHANGE',
    object_id: String(body.items[0].id), status: 'MONITORING', request_id: requestId, kind: 'WARNING' }]);
});

it('rejects unconfirmed or changed counts and preserves room, audit and bookings', async () => {
  await request();
  const change = { status: 'OUT_OF_SERVICE', outOfServiceReason: 'Sửa điện' };
  for (const confirmedImpact of [undefined, zero]) {
    const { body } = await update({ ...change, confirmedImpact }).expect(409);
    expect(body.error).toMatchObject({ code: 'CONFLICT', details: { reason: 'IMPACT_CHANGED', impact: oneApproved } });
  }
  expect((await db.query('SELECT status, version FROM room')).rows).toEqual([{ status: 'ACTIVE', version: 1 }]);
  expect((await db.query("SELECT * FROM audit_log WHERE object_type='ROOM'")).rowCount).toBe(0);
  expect((await db.query('SELECT * FROM impact_event')).rowCount).toBe(0);
  const { body } = await update({ ...change, confirmedImpact: oneApproved }).expect(200);
  expect(body.impactEventId).toBeTruthy();
  expect((await db.query('SELECT event_type, impact_starts_at, impact_ends_at FROM impact_event')).rows)
    .toEqual([{ event_type: 'ROOM_CHANGE', impact_starts_at: clock.now(), impact_ends_at: null }]);
});

it('invalidates a temporary hold, skips empty intervals and ignores withdrawals', async () => {
  await createHold({ roomId, applicantId, startsAt, endsAt, holdExpiresAt: '2026-12-22T00:15:00Z' });
  const free = { ...exam(), startsAt: '2026-12-22T03:00:00Z', endsAt: '2026-12-22T04:00:00Z' };
  const { body } = await admin.post('/api/schedules').send(free).expect(201);
  expect(body).not.toHaveProperty('impactEventId');
  await admin.patch('/api/schedules/' + body.items[0].id).send({ version: 1, active: false }).expect(200);
  expect((await db.query('SELECT * FROM impact_event')).rowCount).toBe(0);
  await admin.post('/api/schedules').send({ ...exam(), confirmedImpact: { ...zero, invalidatedHolds: 1 } }).expect(201);
  expect((await db.query('SELECT status FROM room_booking')).rows[0].status).toBe('INVALIDATED');
});

it('checks only bookings exceeding reduced capacity and leaves a suitable request alone', async () => {
  const { requestId } = await request({ attendeeCount: 40 });
  await request({ attendeeCount: 25, startsAt: '2026-12-22T03:00:00Z', endsAt: '2026-12-22T04:00:00Z' });
  await admin.post(preview).send({ kind: 'ROOM', roomId, startsAt: clock.now(), endsAt: null,
    unsuitableFor: { capacity: 30 } }).expect(200, oneApproved);
  await update({ capacity: 30, confirmedImpact: oneApproved }).expect(200);
  expect((await db.query('SELECT request_id FROM request_impact')).rows).toEqual([{ request_id: requestId }]);
});

it.each([0, 1])('detects equipment reduction to %i, including removal', async quantity => {
  const equipmentId = Number((await createEquipment()).id);
  await setRoomEquipment(roomId, [{ equipmentId, quantity: 3 }]);
  const { requestId } = await request({ status: 'PENDING' });
  await db.query('INSERT INTO request_equipment (request_id,equipment_id,quantity) VALUES ($1,$2,2)',
    [requestId, equipmentId]);
  await request({ startsAt: '2026-12-22T03:00:00Z', endsAt: '2026-12-22T04:00:00Z' });
  const equipment = quantity ? [{ equipmentId, quantity }] : [];
  await update({ equipment, confirmedImpact: { ...zero, pending: 1 } }).expect(200);
  expect((await db.query('SELECT request_id FROM request_impact')).rows).toEqual([{ request_id: requestId }]);
  expect((await db.query('SELECT * FROM email_outbox')).rowCount).toBe(0);
});

it('handles a block moving onto a booking and avoids repeated warnings for a reason edit', async () => {
  await request();
  const { body } = await admin.post('/api/room-blocks').send({ roomId, blockType: 'OTHER', reason: 'Sửa cửa',
    startsAt: '2026-12-22T03:00:00Z', endsAt: '2026-12-22T04:00:00Z' }).expect(201);
  const path = '/api/room-blocks/' + body.id;
  const moved = await admin.patch(path).send({ version: 1, startsAt, endsAt, confirmedImpact: oneApproved }).expect(200);
  expect(moved.body.impactEventId).toBeTruthy();
  await admin.patch(path).send({ version: 2, reason: 'Sửa cửa sổ' }).expect(200);
  const shorter = { kind: 'BLOCK', roomId, startsAt, endsAt: '2026-12-22T01:45:00Z' };
  await admin.post(preview).send({ ...shorter, id: body.id }).expect(200, zero);
  const { body: confirmedImpact } = await admin.post(preview).send(shorter).expect(200);
  await admin.patch(path).send({ version: 3, endsAt: shorter.endsAt, confirmedImpact }).expect(200);
  expect((await db.query('SELECT * FROM impact_event')).rowCount).toBe(1);
});

it('checks aggregate impact for weekly schedules before saving any occurrence', async () => {
  await request({ startsAt: '2026-12-29T01:00:00Z', endsAt: '2026-12-29T02:00:00Z' });
  const data = { ...exam(), repeatWeeks: 2 };
  await admin.post(preview).send({ kind: 'SCHEDULE', roomId, startsAt, endsAt, repeatWeeks: 2 })
    .expect(200, oneApproved);
  await admin.post('/api/schedules').send({ ...data, confirmedImpact: zero }).expect(409);
  expect((await db.query('SELECT * FROM class_exam_schedule')).rowCount).toBe(0);
  const { body } = await admin.post('/api/schedules').send({ ...data, confirmedImpact: oneApproved }).expect(201);
  expect(body.items).toHaveLength(2);
  expect(body.impactEventId).toBeTruthy();
});

it('rolls back schedule and audit when the impact event cannot be persisted', async () => {
  await request();
  const before = (await db.query('SELECT count(*) FROM audit_log')).rows;
  await db.query('ALTER TABLE impact_event ADD CONSTRAINT fail_impact_test CHECK (false)');
  try {
    await admin.post('/api/schedules').send({ ...exam(), confirmedImpact: oneApproved }).expect(500);
    expect((await db.query('SELECT count(*) FROM audit_log')).rows).toEqual(before);
    expect((await db.query('SELECT * FROM class_exam_schedule')).rowCount).toBe(0);
    expect((await db.query('SELECT * FROM email_outbox')).rowCount).toBe(0);
  } finally {
    await db.query('ALTER TABLE impact_event DROP CONSTRAINT fail_impact_test');
  }
});

describe('tự gỡ cờ khi phòng và khung giờ hợp lệ trở lại', () => {
  const date = '2026-12-22';
  beforeEach(() => createCoverage(roomId, date));
  const impacts = async () => (await db.query('SELECT status, resolution FROM request_impact ORDER BY event_id')).rows;
  const mails = async () => (await db.query('SELECT kind FROM email_outbox ORDER BY id')).rows.map(row => row.kind);
  const addExam = async (changes = {}) => (await admin.post('/api/schedules')
    .send({ ...exam(), confirmedImpact: oneApproved, ...changes }).expect(201)).body.items[0];
  const withdraw = (item, path = '/api/schedules/') => admin.patch(path + item.id).send({ version: item.version, active: false }).expect(200);
  const cleared = { status: 'RESOLVED', resolution: 'ROOM_CLEARED' };
  const monitoring = { status: 'MONITORING', resolution: null };

  it('rút lịch nhập nhầm: gỡ cờ, tăng version và gửi email báo lại', async () => {
    const { requestId } = await request();
    const item = await addExam();
    const version = async () => (await db.query('SELECT version FROM booking_request WHERE id=$1', [requestId])).rows[0].version;
    const before = await version();
    await withdraw(item);
    expect(await impacts()).toEqual([cleared]);
    expect(await mails()).toEqual(['WARNING', 'RESTORED']);
    expect(await version()).toBe(before + 1);
    expect((await db.query("SELECT * FROM audit_log WHERE action='IMPACT_CLEARED'")).rowCount).toBe(1);
  });

  it('dời lịch sang giờ không chồng lấn thì gỡ cờ', async () => {
    await request();
    const item = await addExam();
    await admin.patch('/api/schedules/' + item.id)
      .send({ version: 1, startsAt: '2026-12-22T06:00:00Z', endsAt: '2026-12-22T07:00:00Z' }).expect(200);
    expect(await impacts()).toEqual([cleared]);
  });

  it('còn lịch khác đè thì giữ cờ, gỡ nốt mới bỏ và chỉ gửi một email', async () => {
    await request();
    const first = await addExam();
    const second = await addExam({ content: 'Thi lại' });
    await withdraw(first);
    expect(await impacts()).toEqual([monitoring, monitoring]);
    await withdraw(second);
    expect(await impacts()).toEqual([cleared, cleared]);
    expect((await mails()).filter(kind => kind === 'RESTORED')).toHaveLength(1);
  });

  it('mở lại phòng đã ngừng; hồ sơ chờ xử lý được gỡ cờ mà không gửi email', async () => {
    await request({ status: 'PENDING' });
    await update({ status: 'OUT_OF_SERVICE', outOfServiceReason: 'x',
      confirmedImpact: { ...zero, pending: 1 } }).expect(200);
    await admin.patch('/api/rooms/' + roomId).send({ version: 2, status: 'ACTIVE' }).expect(200);
    expect(await impacts()).toEqual([cleared]);
    expect(await mails()).toEqual([]);
  });

  it('thiếu xác nhận lịch thì giữ cờ, xác nhận đủ mới gỡ', async () => {
    await request();
    const item = await addExam();
    await db.query('UPDATE schedule_coverage SET exam_complete=false');
    await withdraw(item);
    expect(await impacts()).toEqual([monitoring]);
    await admin.put('/api/schedule-coverage').send({ roomId, date, classComplete: true, examComplete: true }).expect(200);
    expect(await impacts()).toEqual([cleared]);
  });

  it('không tự gỡ ảnh hưởng gắn với sự cố', async () => {
    await request();
    const item = await addExam();
    const staff = (await createAccount({ role: 'STAFF' })).id;
    const { rows } = await db.query(
      "INSERT INTO incident (room_id, reporter_id, description) VALUES ($1,$2,'x') RETURNING id", [roomId, staff]);
    await db.query('UPDATE impact_event SET incident_id=$1', [rows[0].id]);
    await withdraw(item);
    expect(await impacts()).toEqual([monitoring]);
  });
});
