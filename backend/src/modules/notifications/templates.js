const titles = {
  RECEIVED: 'Đã nhận hồ sơ mượn phòng', APPROVED: 'Hồ sơ mượn phòng đã được duyệt',
  REJECTED: 'Hồ sơ mượn phòng bị từ chối', CANCELLED: 'Hồ sơ mượn phòng đã hủy',
  ROOM_CHANGED: 'Thông báo đổi phòng', WARNING: 'Phòng mượn bị ảnh hưởng',
  RESTORED: 'Phòng đã có thể sử dụng lại',
};
const formatter = new Intl.DateTimeFormat('vi-VN', {
  timeZone: 'Asia/Ho_Chi_Minh', dateStyle: 'short', timeStyle: 'short',
});
const time = value => value == null ? 'chưa xác định' : formatter.format(new Date(value));
const reasons = { INVALID_INFO: 'Thông tin không hợp lệ', UNSUITABLE_ROOM: 'Phòng không phù hợp', OTHER: 'Khác' };

export function renderEmail(kind, data) {
  const subject = titles[kind] + ' – ' + data.requestCode;
  const lines = [subject, 'Hoạt động: ' + data.activityName, 'Phòng: ' + data.roomCode + ' – ' + data.roomName,
    'Thời gian: ' + time(data.startsAt) + ' đến ' + time(data.endsAt) + ' (giờ Việt Nam)'];
  if (kind === 'ROOM_CHANGED') {
    lines.push('Phòng cũ: ' + data.oldRoomCode + ' – ' + data.oldRoomName,
      'Phòng mới: ' + data.newRoomCode + ' – ' + data.newRoomName);
  }
  if (kind === 'REJECTED') lines.push('Loại lý do: ' + reasons[data.reasonType]);
  if (data.reason) lines.push('Lý do: ' + data.reason);
  if (kind === 'WARNING') lines.push(data.summary, 'Ảnh hưởng từ ' + time(data.affectedFrom) + ' đến ' + time(data.affectedTo));
  if (kind === 'RESTORED') lines.push('Khôi phục từ ' + time(data.restoredFrom) + ' đến ' + time(data.restoredTo));
  return { subject, text: lines.join('\n') };
}
