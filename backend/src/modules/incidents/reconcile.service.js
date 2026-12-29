import { ErrorCodes } from '../../common/errors.js';
import { assertRoomAvailable } from '../booking-search/hold.service.js';
import * as requests from '../requests/request.repository.js';
import { requestEmail } from '../requests/staff-booking.js';
import * as repository from './impact.repository.js';

// Tự gỡ cờ do quản trị viên gây ra khi phòng và khung giờ của hồ sơ hợp lệ trở lại.
// Ảnh hưởng gắn với sự cố vẫn do cán bộ khôi phục. Người gọi đã khóa phòng.
export function reconcileService({ audit, services }) {
  const { outbox } = services.notifications;

  return async function reconcileRoom(client, { roomId, actorId, now, correlationId }) {
    for (const request of await repository.findClearableRequests(client, roomId, now)) {
      const room = await usableRoom(client, request, now);
      if (!room) continue;
      const { requestId, applicantId, status } = request;
      await repository.clearAdminImpacts(client, { requestId, roomId, actorId, now });
      await requests.bumpRequestVersions(client, [requestId]);
      const auditLogId = await audit.write(client, {
        actorId, requestId, objectType: 'REQUEST', objectId: requestId, action: 'IMPACT_CLEARED', correlationId,
      });
      // Chỉ hồ sơ đã duyệt từng nhận email cảnh báo, và chỉ báo khi không còn ảnh hưởng nào khác.
      if (status !== 'APPROVED' || await repository.hasMonitoringImpact(client, requestId)) continue;
      await outbox.enqueue(client, {
        auditLogId, requestId, kind: 'RESTORED', recipient: await requests.findEmail(client, applicantId),
        content: { ...requestEmail(request, room), restoredFrom: request.startsAt, restoredTo: request.endsAt },
      });
    }
  };

  async function usableRoom(client, request, now) {
    const equipment = await requests.readRequestEquipment(client, request.requestId);
    try {
      return await assertRoomAvailable(client, { ...request, equipment }, now, request.bookingId);
    } catch (error) {
      // Lỗi đọc dữ liệu (có cause) thì hủy cả thao tác; chưa hợp lệ thì giữ cờ.
      if (error.cause || (error.code !== ErrorCodes.CONFLICT && error.code !== ErrorCodes.UNDETERMINED)) throw error;
      return null;
    }
  }
}
