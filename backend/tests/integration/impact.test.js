import { expect, it } from 'vitest';
import * as audit from '../../src/common/audit.js';
import * as db from '../../src/config/db.js';
import { impactService } from '../../src/modules/incidents/impact.service.js';
import * as outbox from '../../src/modules/notifications/outbox.js';
import { createAuditLog, createHold, createRequest } from '../helpers/fixtures.js';
import { useBookingApi } from './booking-api.js';

const t = useBookingApi();
const at = (time) => new Date(`2026-12-14T${time}:00+07:00`);

function setup() {
  const { fixture } = t;
  const roomId = Number(fixture.rooms.D101.id);
  const applicantId = fixture.accounts.NDK1.id;
  const actorId = Number(fixture.accounts.CB1.id);
  const range = { roomId, startsAt: at('08:00'), endsAt: at('11:30') };
  const service = impactService({ db, audit, clock: fixture.clock, services: { notifications: { outbox } } });
  const seed = (status, start, end, attendeeCount) => createRequest({
    roomId, applicantId, startsAt: at(start), endsAt: at(end), status, attendeeCount,
  });
  return { roomId, applicantId, actorId, range, service, seed };
}

it('xem trước khoảng đóng theo sức chứa và số thiết bị mà không ghi dữ liệu', async () => {
  const { seed, roomId, applicantId, service } = setup();
  const approved = await seed('APPROVED', '08:00', '09:00', 40);
  await seed('PENDING', '09:30', '10:30', 25);
  await seed('CANCELLED', '08:00', '09:00', 50);
  await seed('REJECTED', '08:00', '09:00', 50);
  await createHold({ roomId, applicantId, startsAt: at('16:00'), endsAt: at('17:00'),
    holdExpiresAt: new Date(t.fixture.clock.now().getTime() - 1) });
  const equipmentId = Number(t.fixture.equipment.mic.id);
  await db.query('INSERT INTO request_equipment (request_id, equipment_id, quantity) VALUES ($1,$2,2)', [approved.requestId, equipmentId]);
  const range = { roomId, startsAt: at('09:00'), endsAt: null };
  expect(await service.previewImpact(db, range)).toEqual({ invalidatedHolds: 0, pending: 1, approved: 1 });
  expect(await service.previewImpact(db, { ...range, unsuitableFor: { capacity: 30 } })).toEqual({ invalidatedHolds: 0, pending: 0, approved: 1 });
  expect(await service.previewImpact(db, { ...range, unsuitableFor: { equipment: [{ equipmentId, quantity: 1 }] } }))
    .toEqual({ invalidatedHolds: 0, pending: 0, approved: 1 });
  expect((await db.query('SELECT id FROM impact_event')).rowCount).toBe(0);
});

it('ghi ảnh hưởng, vô hiệu giữ chỗ và gửi một cảnh báo trên mỗi hồ sơ đã duyệt', async () => {
  const { seed, roomId, actorId, applicantId, range, service } = setup();
  const first = await seed('APPROVED', '07:30', '08:30');
  const second = await seed('APPROVED', '09:00', '10:00');
  const pending = await seed('PENDING', '10:30', '11:30');
  const now = t.fixture.clock.now();
  await createHold({ roomId, applicantId, startsAt: at('13:00'), endsAt: at('14:00'), holdExpiresAt: now });
  const auditLogId = await createAuditLog({ actorId });
  const event = { roomId, actorId, auditLogId, eventType: 'ROOM_CHANGE', summary: 'Tạm ngưng',
    impactStartsAt: range.startsAt, impactEndsAt: null, now };
  const result = await db.withTransaction((client) => service.recordImpact(client, event));
  expect(result).toMatchObject({ invalidatedHolds: 1, pendingRequestIds: [Number(pending.requestId)],
    approvedRequestIds: [Number(first.requestId), Number(second.requestId)] });
  expect((await db.query("SELECT id FROM room_booking WHERE status = 'INVALIDATED'")).rowCount).toBe(1);
  const replay = await db.withTransaction((client) => service.recordImpact(client, event));
  expect(replay.eventId).toBe(result.eventId);
  expect((await db.query('SELECT id FROM impact_event')).rowCount).toBe(1);
  expect((await db.query("SELECT request_id FROM email_outbox WHERE kind = 'WARNING' ORDER BY request_id")).rows)
    .toEqual([{ request_id: first.requestId }, { request_id: second.requestId }]);
  expect((await db.query('SELECT version FROM booking_request ORDER BY id')).rows).toEqual([{ version: 2 }, { version: 2 }, { version: 2 }]);
});
