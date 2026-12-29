import { bookingConflict } from '../../common/booking-write.js';
import { AppError, ErrorCodes } from '../../common/errors.js';
import * as repository from './request.repository.js';

export function assertFound(entity, message = 'Không tìm thấy hồ sơ') {
  if (!entity) throw new AppError(ErrorCodes.NOT_FOUND, 404, message);
  return entity;
}

export function assertVersion(current, version) {
  if (current !== version) throw new AppError(ErrorCodes.STALE_VERSION, 409, 'Dữ liệu đã thay đổi. Vui lòng tải lại');
}

export async function assertStaffRoom(client, scope, staffId, roomId) {
  if (!await scope.staffCanAccessRoom(client, staffId, roomId)) {
    throw new AppError(ErrorCodes.FORBIDDEN, 403, 'Phòng nằm ngoài phạm vi quản lý');
  }
}

export async function lockStaffRequest(client, { db, scope }, { requestId, staffId, roomId, version }) {
  const reference = assertFound(await repository.locateRequest(client, requestId));
  await assertStaffRoom(client, scope, staffId, reference.roomId);
  if (roomId != null) await assertStaffRoom(client, scope, staffId, roomId);
  const roomIds = [...new Set([Number(reference.roomId), Number(roomId ?? reference.roomId)])];
  await db.lockRooms(client, roomIds);
  const request = assertFound(await repository.readLockedRequest(client, requestId));
  assertVersion(request.version, version);
  if (request.roomId !== reference.roomId) {
    throw new AppError(ErrorCodes.STALE_VERSION, 409, 'Phòng của hồ sơ đã thay đổi. Vui lòng tải lại');
  }
  for (const id of roomIds) await assertStaffRoom(client, scope, staffId, id);
  return { request, roomIds };
}

export async function activeBooking(client, requestId) {
  const booking = await repository.readActiveBooking(client, requestId);
  if (!booking) throw bookingConflict('BOOKING_INACTIVE', 'Hồ sơ không còn lượt đặt đang hiệu lực');
  const equipment = await repository.readRequestEquipment(client, requestId);
  return { bookingId: booking.id, equipment };
}

export function requestEmail(request, room = { code: request.roomCode, name: request.roomName }) {
  return { requestCode: request.code, activityName: request.activityName, roomCode: room.code, roomName: room.name,
    startsAt: request.startsAt, endsAt: request.endsAt };
}
