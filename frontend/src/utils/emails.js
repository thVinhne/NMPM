import { formatRange } from './datetime.js';
import { REJECT_REASONS } from './labels.js';

export const EMAIL_STATUS = { UNSENT: 'Chưa gửi', UNKNOWN: 'Không xác định', PENDING: 'Đang chờ gửi', SENDING: 'Đang gửi', ACCEPTED: 'Đã tiếp nhận' };
export const EMAIL_KINDS = {
  RECEIVED: 'Tiếp nhận', APPROVED: 'Duyệt', REJECTED: 'Từ chối', CANCELLED: 'Hủy',
  ROOM_CHANGED: 'Đổi phòng', WARNING: 'Cảnh báo ảnh hưởng', RESTORED: 'Khôi phục phòng',
};

/** `content` là dữ liệu để dựng email, xem backend/src/modules/notifications/templates.js. */
export function contentRows({ kind, requestCode, content }) {
  const reason = [REJECT_REASONS[content.reasonType], content.reason].filter(Boolean).join(': ');
  return [
    ['Loại thông báo', EMAIL_KINDS[kind] ?? kind],
    ['Mã hồ sơ', requestCode],
    ['Hoạt động', content.activityName],
    ['Thời gian sử dụng', content.startsAt && content.endsAt && formatRange(content.startsAt, content.endsAt)],
    ...(kind === 'ROOM_CHANGED'
      ? [['Phòng cũ', content.oldRoomCode], ['Phòng mới', content.newRoomCode]] : [['Phòng', content.roomCode]]),
    ['Ảnh hưởng', content.summary],
    ['Lý do', reason],
  ].filter(([, value]) => value);
}
