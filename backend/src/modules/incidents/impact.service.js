import { bumpRequestVersions } from '../requests/request.repository.js';
import { requestEmail } from '../requests/staff-booking.js';
import * as repository from './impact.repository.js';

function idsByStatus(rows, status) {
  return rows.filter((row) => row.status === status).map(({ requestId }) => Number(requestId));
}

export function impactService({ db, audit, clock, services }) {
  const outbox = services.notifications.outbox;
  return { previewImpact, recordImpact, applyImpact, recordedRequests };

  async function recordedRequests(client, eventId) {
    const rows = await repository.findRecordedRequests(client, eventId);
    return { pendingRequestIds: idsByStatus(rows, 'PENDING'), approvedRequestIds: idsByStatus(rows, 'APPROVED') };
  }

  async function previewImpact(client, options) {
    const rows = await repository.findAffectedBookings(client, { ...options, now: clock.now() });
    return {
      invalidatedHolds: rows.filter(({ bookingStatus }) => bookingStatus === 'TEMP_HOLD').length,
      pending: idsByStatus(rows, 'PENDING').length,
      approved: idsByStatus(rows, 'APPROVED').length,
    };
  }

  async function recordImpact(client, event) {
    // B10 locks the room before writing its source data. This is also safe for direct callers.
    await db.lockRooms(client, [event.roomId]);
    const previous = await repository.findRecordedImpact(client, event);
    if (previous) {
      return { eventId: Number(previous.id), invalidatedHolds: 0, ...await recordedRequests(client, previous.id) };
    }
    const eventId = await repository.insertImpact(client, event);
    const impact = await applyImpact(client, eventId, event);
    return { eventId: Number(eventId), ...impact };
  }

  async function applyImpact(client, eventId, event) {
    const { roomId, impactStartsAt, impactEndsAt, unsuitableFor, now } = event;
    const rows = await repository.findAffectedBookings(client, {
      roomId, startsAt: impactStartsAt, endsAt: impactEndsAt, unsuitableFor, now,
    });
    const holds = rows.filter(({ bookingStatus }) => bookingStatus === 'TEMP_HOLD').map(({ bookingId }) => bookingId);
    const invalidatedHolds = await repository.invalidateHolds(client, holds, now);
    const ids = await repository.addRequestImpacts(client, eventId,
      rows.filter(({ requestId }) => requestId != null).map(({ requestId }) => requestId), now);
    await bumpRequestVersions(client, ids);
    const inserted = new Set(ids);
    const affected = rows.filter(({ requestId }) => inserted.has(requestId));
    for (const request of affected.filter(({ status }) => status === 'APPROVED')) {
      if (await repository.alreadyWarned(client, eventId, request.requestId)) continue;
      await warn(client, eventId, event, request);
    }
    return { invalidatedHolds, pendingRequestIds: idsByStatus(affected, 'PENDING'),
      approvedRequestIds: idsByStatus(affected, 'APPROVED') };
  }

  async function warn(client, eventId, event, request) {
    const message = {
      auditLogId: event.auditLogId, requestId: request.requestId, kind: 'WARNING', recipient: request.email,
      content: { ...requestEmail(request), affectedFrom: event.impactStartsAt,
        affectedTo: event.impactEndsAt ?? null, summary: event.summary },
    };
    if (await outbox.enqueue(client, message) !== null) return;
    // Một lần sửa có thể ảnh hưởng nhiều hồ sơ của cùng một người nhận.
    const auditLogId = await audit.write(client, {
      actorId: event.actorId, requestId: request.requestId, objectType: 'IMPACT', objectId: eventId,
      action: 'IMPACT_WARNING', correlationId: await repository.readAuditCorrelation(client, event.auditLogId),
    });
    await outbox.enqueue(client, { ...message, auditLogId });
  }
}
