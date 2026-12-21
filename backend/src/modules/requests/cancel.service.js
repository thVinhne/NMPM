import { bookingConflict } from '../../common/booking-write.js';
import { AppError, ErrorCodes } from '../../common/errors.js';
import * as repository from './request.repository.js';
import { assertRequestOwner, writeRequestEvent } from './request.service.js';

const HOURS_24_MS = 24 * 60 * 60 * 1000;

function cancellationView({ id, status, version }) {
  return { id: Number(id), status, version };
}

export function cancelService({ db, audit, services }) {
  const outbox = services.notifications.outbox;

  return async function cancelRequest(client, { requestId, applicantId, version, reason }, now, correlationId) {
    const reference = await repository.locateRequest(client, requestId);
    assertRequestOwner(reference, applicantId);
    await db.lockRooms(client, [reference.roomId]);
    const request = await repository.readLockedRequest(client, requestId);
    assertRequestOwner(request, applicantId);
    if (request.status === 'CANCELLED') return cancellationView(request);
    if (request.version !== version || request.roomId !== reference.roomId) {
      throw new AppError(ErrorCodes.STALE_VERSION, 409, 'Hồ sơ đã thay đổi. Vui lòng tải lại');
    }
    if (!['PENDING', 'APPROVED'].includes(request.status)) {
      throw bookingConflict('REQUEST_NOT_CANCELLABLE', 'Không thể hủy hồ sơ ở trạng thái hiện tại');
    }
    if (request.status === 'APPROVED' && request.startsAt - now < HOURS_24_MS) {
      throw new AppError(ErrorCodes.FORBIDDEN, 403, 'Đã quá hạn hủy. Vui lòng liên hệ cán bộ', {
        reason: 'CANCEL_WINDOW_CLOSED',
      });
    }

    const after = cancellationView(await repository.cancelBooking(client, requestId, applicantId, now));
    await writeRequestEvent(client, { audit, outbox }, {
      requestId, actorId: applicantId, action: 'CANCEL', reason, before: cancellationView(request), after,
      correlationId, kind: 'CANCELLED', content: {
        requestCode: request.code, activityName: request.activityName, roomCode: request.roomCode,
        roomName: request.roomName, startsAt: request.startsAt, endsAt: request.endsAt, reason,
      },
    });
    return after;
  };
}
