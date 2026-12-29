import { checkAvailability, expireStaleHolds } from '../../common/availability.js';
import { assertBookingWindow, bookingConflict } from '../../common/booking-write.js';
import { AppError, ErrorCodes } from '../../common/errors.js';
import * as repository from './hold.repository.js';

const MINUTE_MS = 60_000;

export function holdExpired() {
  return bookingConflict('HOLD_EXPIRED', 'Chỗ giữ không còn hiệu lực');
}

export async function lockOwnedHold(client, db, holdId, applicantId, newRoomId) {
  await repository.lockHold(client, holdId);
  const hold = await repository.locateHold(client, holdId);
  if (!hold) throw new AppError(ErrorCodes.NOT_FOUND, 404, 'Không tìm thấy chỗ giữ');
  if (String(hold.applicantId) !== String(applicantId)) {
    throw new AppError(ErrorCodes.FORBIDDEN, 403, 'Không có quyền truy cập chỗ giữ');
  }
  const roomIds = [...new Set([Number(hold.roomId), Number(newRoomId ?? hold.roomId)])];
  await db.lockRooms(client, roomIds);
  return { hold: await repository.readLockedHold(client, holdId), roomIds };
}

export async function assertRoomAvailable(client, booking, now, ignoreBookingId) {
  const room = await repository.readSuitableRoom(client, booking).catch(readError);
  if (!room) throw new AppError(ErrorCodes.NOT_FOUND, 404, 'Không tìm thấy phòng');
  if (!room.suitable) throw bookingConflict('ROOM_UNSUITABLE', 'Phòng không còn đáp ứng nhu cầu');
  const { result } = await checkAvailability(client, { ...booking, now, ignoreBookingId }, { throwOnReadError: true })
    .catch(readError);
  if (result === 'UNDETERMINED') readError();
  if (result === 'CONFLICT') throw bookingConflict('ROOM_BUSY', 'Phòng đã có lịch trong khung giờ này');
  return room;
}

function readError(cause) {
  if (cause) console.error({ task: 'room-check', error: cause });
  const error = new AppError(ErrorCodes.UNDETERMINED, 422, 'Chưa xác định được lịch phòng. Vui lòng thử lại.');
  error.cause = cause;
  throw error;
}

function holdView({ id, roomId, startsAt, endsAt, holdExpiresAt, version }) {
  return { id: Number(id), roomId: Number(roomId), startsAt, endsAt, holdExpiresAt, status: 'TEMP_HOLD', version };
}

export function holdService({ db, audit }) {
  return { createHold, updateHold, releaseHold };

  async function createHold(client, booking, now, correlationId) {
    assertBookingWindow(booking, now);
    // Mỗi người chỉ giữ một phòng: nhả chỗ giữ tạm cũ trước khi kiểm tra phòng mới.
    // Cùng một giao dịch, nên giữ phòng mới thất bại thì chỗ cũ vẫn còn.
    await repository.lockApplicant(client, booking.applicantId);
    const roomIds = [...new Set([booking.roomId, ...await repository.listTempHoldRoomIds(client, booking.applicantId)])];
    await db.lockRooms(client, roomIds);
    await expireStaleHolds(client, roomIds, now);
    const previous = await repository.releaseTempHolds(client, booking.applicantId, now);
    await assertRoomAvailable(client, booking, now);
    const minutes = await repository.readHoldMinutes(client);
    const holdExpiresAt = new Date(now.getTime() + minutes * MINUTE_MS);
    const id = await repository.insertHold(client, booking, holdExpiresAt, now);
    await repository.setHoldEquipment(client, id, booking.equipment);
    const after = holdView({ ...booking, id, holdExpiresAt, version: 1 });
    await audit.write(client, { actorId: booking.applicantId, objectType: 'HOLD', objectId: id,
      action: 'HOLD_CREATE', after, correlationId });
    for (const old of previous.filter(({ status }) => status === 'RELEASED')) {
      await audit.write(client, { actorId: booking.applicantId, objectType: 'HOLD', objectId: old.id,
        action: 'HOLD_RELEASE', reason: 'Giữ phòng khác', before: { status: 'TEMP_HOLD', roomId: Number(old.roomId) },
        after: { status: 'RELEASED' }, correlationId });
    }
    return after;
  }

  async function updateHold(client, holdId, applicantId, patch, now, correlationId) {
    const { hold, roomIds } = await lockOwnedHold(client, db, holdId, applicantId, patch.roomId);
    if (hold.status !== 'TEMP_HOLD' || hold.holdExpiresAt < now) throw holdExpired();
    if (hold.version !== patch.version) throw new AppError(ErrorCodes.STALE_VERSION, 409, 'Chỗ giữ đã thay đổi');
    const equipment = patch.equipment ?? await repository.getHoldEquipment(client, holdId);
    const booking = { ...hold, ...patch, equipment };
    assertBookingWindow(booking, hold.createdAt);
    await expireStaleHolds(client, roomIds, now);
    await assertRoomAvailable(client, booking, now, holdId);
    await repository.updateHoldBooking(client, holdId, booking);
    if (patch.equipment !== undefined) await repository.setHoldEquipment(client, holdId, equipment);
    const after = holdView({ ...booking, version: hold.version + 1 });
    await audit.write(client, { actorId: applicantId, objectType: 'HOLD', objectId: holdId,
      action: 'HOLD_UPDATE', before: holdView(hold), after, correlationId });
    return after;
  }

  async function releaseHold(client, holdId, applicantId, now, correlationId) {
    const { hold, roomIds } = await lockOwnedHold(client, db, holdId, applicantId);
    if (['REQUEST_HOLD', 'APPROVED'].includes(hold.status)) {
      throw bookingConflict('HOLD_SUBMITTED', 'Chỗ giữ đã gửi thành hồ sơ, hãy hủy hồ sơ');
    }
    if (hold.status !== 'TEMP_HOLD') return;
    await expireStaleHolds(client, roomIds, now);
    if (hold.holdExpiresAt < now) return;
    await repository.finishHold(client, holdId, 'RELEASED', now);
    await audit.write(client, { actorId: applicantId, objectType: 'HOLD', objectId: holdId,
      action: 'HOLD_RELEASE', before: holdView(hold), after: { status: 'RELEASED' }, correlationId });
  }
}
