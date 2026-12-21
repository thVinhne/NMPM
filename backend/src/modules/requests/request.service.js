import { createHash } from 'node:crypto';
import { bookingConflict, assertBookingWindow } from '../../common/booking-write.js';
import { expireStaleHolds } from '../../common/availability.js';
import { AppError, ErrorCodes } from '../../common/errors.js';
import { localDateString } from '../../common/tz.js';
import { finishHold, getHoldEquipment } from '../booking-search/hold.repository.js';
import { assertRoomAvailable, holdExpired, lockOwnedHold } from '../booking-search/hold.service.js';
import { formatRequestCode } from './request-code.js';
import * as repository from './request.repository.js';

export function assertRequestOwner(request, applicantId) {
  if (!request) throw new AppError(ErrorCodes.NOT_FOUND, 404, 'Không tìm thấy hồ sơ');
  if (String(request.applicantId) !== String(applicantId)) {
    throw new AppError(ErrorCodes.FORBIDDEN, 403, 'Không có quyền truy cập hồ sơ');
  }
}

export async function writeRequestEvent(client, { audit, outbox }, {
  requestId, actorId, recipientId = actorId, action, reason, before, after, correlationId, kind, content,
}) {
  const auditLogId = await audit.write(client, {
    actorId, requestId, objectType: 'REQUEST', objectId: requestId, action, reason, before, after, correlationId,
  });
  const recipient = await repository.findEmail(client, recipientId);
  await outbox.enqueue(client, { auditLogId, requestId, kind, recipient, content });
}

function received({ id, code }) {
  return { id: Number(id), code, status: 'PENDING', version: 1 };
}

export function requestService({ db, audit, services }) {
  const outbox = services.notifications.outbox;
  return { submitRequest };

  async function submitRequest(client, input, now, correlationId) {
    const { applicantId, operationId, holdId, unitName, activityName, purpose } = input;
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([holdId, unitName, activityName, purpose])).digest('hex');
    await repository.lockOperation(client, operationId);
    const previous = await repository.findOperation(client, operationId);
    if (previous) {
      assertRequestOwner(previous, applicantId);
      if (previous.fingerprint !== fingerprint) throw bookingConflict('OPERATION_REUSED', 'Mã thao tác đã được sử dụng');
      return { replay: true, request: received(previous) };
    }

    const { hold, roomIds } = await lockOwnedHold(client, db, holdId, applicantId);
    if (hold.status !== 'TEMP_HOLD') throw holdExpired();
    await expireStaleHolds(client, roomIds, now);
    // Trả lỗi sau commit để việc đánh dấu EXPIRED không bị rollback.
    if (hold.holdExpiresAt < now) return { error: holdExpired() };
    if (hold.startsAt <= now) {
      await finishHold(client, holdId, 'INVALIDATED', now);
      return { error: bookingConflict('START_TIME_PASSED', 'Đã đến giờ sử dụng phòng') };
    }
    assertBookingWindow(hold, hold.createdAt);
    const equipment = await getHoldEquipment(client, holdId);
    let room;
    try {
      room = await assertRoomAvailable(client, { ...hold, equipment }, now, holdId);
    } catch (error) {
      if (error.code !== ErrorCodes.CONFLICT) throw error;
      await finishHold(client, holdId, 'INVALIDATED', now);
      return { error };
    }

    const month = localDateString(now).slice(0, 7);
    const [year, monthNumber] = month.split('-').map(Number);
    const sequence = await repository.nextRequestNumber(client, `${month}-01`);
    const code = formatRequestCode(year, monthNumber, sequence);
    const request = received(await repository.insertRequest(client, input, hold, code, fingerprint, now));
    await repository.submitHold(client, holdId, request.id);
    await writeRequestEvent(client, { audit, outbox }, {
      requestId: request.id, actorId: applicantId, action: 'SUBMIT', after: request, correlationId, kind: 'RECEIVED',
      content: { requestCode: code, activityName, roomCode: room.code, roomName: room.name,
        startsAt: hold.startsAt, endsAt: hold.endsAt },
    });
    return { replay: false, request };
  }
}
