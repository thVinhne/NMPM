import { expireStaleHolds } from '../../common/availability.js';
import { bookingConflict } from '../../common/booking-write.js';
import { AppError, ErrorCodes } from '../../common/errors.js';
import { assertRoomAvailable } from '../booking-search/hold.service.js';
import * as requests from '../requests/request.repository.js';
import { writeRequestEvent } from '../requests/request.service.js';
import { activeBooking, assertFound, assertStaffRoom, assertVersion, lockStaffRequest, requestEmail }
  from '../requests/staff-booking.js';
import * as repository from './incident.repository.js';

export function incidentService({ db, audit, services }, impact) {
  const { scope } = services.accounts;
  const { outbox } = services.notifications;
  const dependencies = { db, scope };
  const eventWriters = { audit, outbox };

  return { recordIncident, changeRoom, restoreRoom, getIncidents, getImpacts };

  async function recordIncident(client, input, now, correlationId) {
    const { staffId, roomId, startsAt, endsAt, description, eventId } = input;
    await db.lockRooms(client, [roomId]);
    await assertStaffRoom(client, scope, staffId, roomId);
    if (eventId != null) {
      const linked = assertFound(await repository.readImpactEvent(client, eventId), 'Không tìm thấy sự kiện ảnh hưởng');
      if (Number(linked.roomId) !== roomId) {
        throw new AppError(ErrorCodes.FORBIDDEN, 403, 'Sự kiện không thuộc phòng đang xử lý');
      }
      if (linked.incidentId != null) throw bookingConflict('INCIDENT_ALREADY_LINKED', 'Sự kiện đã có sự cố liên kết');
    }
    const incidentId = await repository.insertIncident(client, input, now);
    const auditLogId = await audit.write(client, {
      actorId: staffId, objectType: 'INCIDENT', objectId: incidentId, action: 'INCIDENT_CREATE',
      reason: description, after: { roomId, startsAt, endsAt, status: 'UNRESOLVED' }, correlationId,
    });
    const event = { incidentId, roomId, eventType: 'INCIDENT', impactStartsAt: startsAt, impactEndsAt: endsAt,
      summary: Array.from(description).slice(0, 100).join(''), auditLogId, actorId: staffId, now };
    if (eventId != null) {
      await repository.connectIncident(client, eventId, incidentId);
      const { invalidatedHolds } = await impact.applyImpact(client, eventId, event);
      return { incidentId: Number(incidentId), eventId,
        impact: { invalidatedHolds, ...await impact.recordedRequests(client, eventId) } };
    }
    const { eventId: createdId, ...counts } = await impact.recordImpact(client, event);
    return { incidentId: Number(incidentId), eventId: createdId, impact: counts };
  }

  async function changeRoom(client, { requestId, staffId, newRoomId, reason, version }, now, correlationId) {
    const { request, roomIds } = await lockStaffRequest(client, dependencies, { requestId, staffId, roomId: newRoomId, version });
    if (request.status !== 'APPROVED' || !await repository.hasOpenImpact(client, requestId)) {
      throw bookingConflict('REQUEST_NOT_AFFECTED', 'Hồ sơ đã duyệt phải có ảnh hưởng đang theo dõi để đổi phòng');
    }
    if (Number(request.roomId) === newRoomId) throw bookingConflict('ROOM_UNSUITABLE', 'Hãy chọn một phòng thay thế');
    const { bookingId, equipment } = await activeBooking(client, requestId);
    await expireStaleHolds(client, roomIds, now);
    const newRoom = await assertRoomAvailable(client, { ...request, equipment, roomId: newRoomId }, now, bookingId);
    const changed = await requests.assignRequestRoom(client, { requestId, bookingId, roomId: newRoomId });
    await requests.resolveRequestImpacts(client, { requestId, actorId: staffId, now, resolution: 'ROOM_CHANGED' });
    await writeRequestEvent(client, eventWriters, {
      requestId, actorId: staffId, recipientId: request.applicantId, action: 'ROOM_CHANGE', reason, correlationId,
      before: { roomId: Number(request.roomId), roomCode: request.roomCode, roomName: request.roomName, version },
      after: { roomId: newRoomId, roomCode: newRoom.code, roomName: newRoom.name, version: changed.version },
      kind: 'ROOM_CHANGED', content: { ...requestEmail(request, newRoom), reason,
        oldRoomCode: request.roomCode, oldRoomName: request.roomName, newRoomCode: newRoom.code, newRoomName: newRoom.name },
    });
    return { ...changed, id: Number(changed.id), currentRoomId: Number(changed.currentRoomId) };
  }

  async function restoreRoom(client, input, now, correlationId) {
    const { incidentId, staffId, version, restoreFrom, restoreTo } = input;
    const reference = assertFound(await repository.locateIncident(client, incidentId), 'Không tìm thấy sự cố');
    await db.lockRooms(client, [reference.roomId]);
    await assertStaffRoom(client, scope, staffId, reference.roomId);
    const incident = await repository.readIncidentForRestore(client, incidentId);
    assertVersion(incident.version, version);
    if (!incident.startsAt || restoreFrom < incident.startsAt || restoreTo > incident.endsAt) {
      throw bookingConflict('RESTORE_WINDOW_MISMATCH', 'Khoảng khôi phục phải nằm trong khoảng chặn của sự cố');
    }

    await repository.releaseIncidentRange(client, input);
    const updated = await repository.finishIncident(client, incidentId, now);
    const auditLogId = await audit.write(client, {
      actorId: staffId, objectType: 'INCIDENT', objectId: incidentId, action: 'INCIDENT_RESTORE',
      before: { status: incident.status, version }, after: { status: updated.status, version: updated.version, restoreFrom, restoreTo },
      correlationId,
    });
    const candidates = await repository.findRestoreCandidates(client, input);
    const results = [];
    const byRequest = new Map();
    for (const candidate of candidates) {
      if (!byRequest.has(candidate.requestId)) byRequest.set(candidate.requestId, []);
      byRequest.get(candidate.requestId).push(candidate);
    }
    for (const [requestId, [first, ...rest]] of byRequest) {
      const room = await restorableRoom(client, first, now);
      if (!room) {
        results.push({ requestId: Number(requestId), resolution: 'MONITORING' });
        continue;
      }
      for (const { eventId } of [first, ...rest]) {
        await requests.resolveRequestImpacts(client, { requestId, eventId, actorId: staffId, now, resolution: 'RESTORED' });
      }
      await requests.bumpRequestVersions(client, [requestId]);
      const hasOtherImpacts = await repository.hasOpenImpact(client, requestId);
      results.push({ requestId: Number(requestId), resolution: hasOtherImpacts ? 'MONITORING' : 'RESTORED' });
      if (!hasOtherImpacts) {
        const content = { ...requestEmail(first, room), restoredFrom: restoreFrom, restoredTo: restoreTo };
        const recipient = await requests.findEmail(client, first.applicantId);
        const message = { auditLogId, requestId, kind: 'RESTORED', recipient, content };
        if (await outbox.enqueue(client, message) === null) {
          await writeRequestEvent(client, eventWriters, { requestId, actorId: staffId, recipientId: first.applicantId,
            action: 'REQUEST_RESTORED', correlationId, kind: 'RESTORED', content });
        }
      }
    }
    return { ...updated, id: Number(updated.id), results };
  }

  async function restorableRoom(client, request, now) {
    const equipment = await requests.readRequestEquipment(client, request.requestId);
    try {
      return await assertRoomAvailable(client, { ...request, equipment }, now, request.bookingId);
    } catch (error) {
      if (error.cause || (error.code !== ErrorCodes.CONFLICT && error.code !== ErrorCodes.UNDETERMINED)) throw error;
      return null;
    }
  }

  async function getIncidents(staffId, eventId) {
    const roomIds = await scope.listStaffRoomIds(db, staffId);
    const rows = await repository.listIncidents(db, roomIds, eventId);
    return { items: rows.map((item) => ({ ...item, id: Number(item.id), eventId: Number(item.eventId) })) };
  }

  async function getImpacts(staffId, eventId) {
    const roomIds = await scope.listStaffRoomIds(db, staffId);
    const rows = await repository.listImpacts(db, roomIds, eventId);
    return { items: rows.map((item) => ({ ...item, eventId: Number(item.eventId), requestId: Number(item.requestId) })) };
  }
}
