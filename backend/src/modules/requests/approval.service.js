import { checkAvailability, expireStaleHolds } from '../../common/availability.js';
import { bookingConflict } from '../../common/booking-write.js';
import { addLocalDays, fromLocal } from '../../common/tz.js';
import { readSuitableRoom } from '../booking-search/hold.repository.js';
import { assertRoomAvailable } from '../booking-search/hold.service.js';
import { expandRequestDetail } from './history.service.js';
import * as requests from './request.repository.js';
import { writeRequestEvent } from './request.service.js';
import * as repository from './staff.repository.js';
import { activeBooking, assertFound, assertStaffRoom, lockStaffRequest, requestEmail } from './staff-booking.js';

function assertPending(request) {
  if (request.status !== 'PENDING') throw bookingConflict('REQUEST_NOT_PENDING', 'Hồ sơ không còn ở trạng thái chờ xử lý');
}

export function approvalService({ db, audit, services }) {
  const { scope } = services.accounts;
  const { outbox } = services.notifications;
  const { searchRooms } = services['booking-search'].search;
  const dependencies = { db, scope };
  const events = { audit, outbox };
  return { getQueue, getDetail, conflictCheck, approveRequest, rejectRequest };

  async function getQueue(staffId, { from, to, ...filters }) {
    const roomIds = await scope.listStaffRoomIds(db, staffId);
    const rows = await repository.readQueue(db, roomIds, {
      ...filters, from: from && fromLocal(from, '00:00'), until: to && fromLocal(addLocalDays(to, 1), '00:00'),
    });
    return { items: rows.map((item) => ({ ...item, id: Number(item.id) })) };
  }

  async function getDetail(client, staffId, requestId) {
    await requests.useHistorySnapshot(client);
    const request = assertFound(await requests.readRequestDetail(client, requestId));
    await assertStaffRoom(client, scope, staffId, request.currentRoom.id);
    const detail = await expandRequestDetail(client, request);
    const applicant = await repository.readApplicant(client, request.applicantId);
    return { ...detail, applicant };
  }

  async function conflictCheck(client, { requestId, staffId, roomId }, now) {
    const request = assertFound(await requests.readRequestDetail(client, requestId));
    await assertStaffRoom(client, scope, staffId, request.currentRoom.id);
    await assertStaffRoom(client, scope, staffId, roomId);
    const booking = await requests.readActiveBooking(client, requestId);
    const criteria = { startsAt: request.startsAt, endsAt: request.endsAt, attendeeCount: request.attendeeCount,
      equipment: request.equipment, now, ignoreBookingId: booking?.id };
    try {
      const room = await readSuitableRoom(client, { ...criteria, roomId });
      const availability = room?.suitable
        ? await checkAvailability(client, { ...criteria, roomId })
        : { result: 'CONFLICT', conflicts: [] };
      if (availability.result !== 'CONFLICT') return { ...availability, suggestions: [] };

      const roomIds = new Set(await scope.listStaffRoomIds(client, staffId));
      const { rooms } = await searchRooms(client, criteria);
      return { ...availability, suggestions: rooms.filter((candidate) =>
        candidate.id !== roomId && roomIds.has(candidate.id) && candidate.availability === 'FREE'),
      };
    } catch (error) {
      console.error({ task: 'conflict-check', requestId, error });
      return { result: 'UNDETERMINED', conflicts: [], suggestions: [] };
    }
  }

  async function approveRequest(client, input, now, correlationId) {
    const { requestId, staffId, roomId } = input;
    const { request, roomIds } = await lockStaffRequest(client, dependencies, input);
    assertPending(request);
    if (request.startsAt <= now) throw bookingConflict('START_TIME_PASSED', 'Đã đến giờ sử dụng phòng');
    const { bookingId, equipment } = await activeBooking(client, requestId);
    await expireStaleHolds(client, roomIds, now);
    const room = await assertRoomAvailable(client, { ...request, roomId, equipment }, now, bookingId);
    const updated = await requests.assignRequestRoom(client, { requestId, bookingId, roomId });
    await requests.resolveRequestImpacts(client, { requestId, actorId: staffId, now, resolution: 'APPROVED' });
    const after = { ...updated, id: Number(updated.id), currentRoomId: Number(updated.currentRoomId) };
    await writeRequestEvent(client, events, {
      requestId, actorId: staffId, recipientId: request.applicantId, action: 'APPROVE', correlationId,
      before: { status: request.status, currentRoomId: Number(request.roomId), version: request.version }, after,
      kind: 'APPROVED', content: requestEmail(request, room),
    });
    return after;
  }

  async function rejectRequest(client, input, now, correlationId) {
    const { requestId, staffId, reasonType, reason } = input;
    const { request } = await lockStaffRequest(client, dependencies, input);
    assertPending(request);
    const updated = await repository.rejectBooking(client, { requestId, reasonType, reason, now });
    await requests.resolveRequestImpacts(client, { requestId, actorId: staffId, now, resolution: 'REJECTED' });
    const after = { ...updated, id: Number(updated.id) };
    await writeRequestEvent(client, events, {
      requestId, actorId: staffId, recipientId: request.applicantId, action: 'REJECT', reason, correlationId,
      before: { status: request.status, version: request.version }, after: { ...after, reasonType },
      kind: 'REJECTED', content: { ...requestEmail(request), reasonType, reason },
    });
    return after;
  }
}
