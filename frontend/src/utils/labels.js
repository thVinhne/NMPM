export const REQUEST_STATUS = { PENDING: 'Chờ xử lý', APPROVED: 'Đã duyệt', REJECTED: 'Bị từ chối', CANCELLED: 'Đã hủy' };
export const REJECT_REASONS = { INVALID_INFO: 'Thông tin sai/thiếu', UNSUITABLE_ROOM: 'Phòng không phù hợp', OTHER: 'Lý do khác' };
export const CONFLICT_KINDS = { CLASS: 'lịch học', EXAM: 'lịch thi', BLOCK: 'khoảng chặn phòng', BOOKING: 'lượt đặt khác' };
export const ROLES = { APPLICANT: 'Người đăng ký', STAFF: 'Cán bộ quản lý phòng', ADMIN: 'Quản trị viên' };

/** 'E301 · Phòng thảo luận' */
export const roomTitle = (room) => (room.name && room.name !== room.code ? `${room.code} · ${room.name}` : room.code);

/** [{ equipmentId, quantity }] -> 'Máy chiếu × 1, Micro × 2' */
export function equipmentText(needs, equipment) {
  if (!needs.length) return 'Không cần thiết bị';
  return needs.map(({ equipmentId, quantity, name }) => {
    const label = name ?? equipment.find(({ id }) => id === equipmentId)?.name ?? 'Thiết bị';
    return `${label} × ${quantity}`;
  }).join(', ');
}

export function placeText(room, buildings) {
  const building = buildings.find(({ id }) => id === room.buildingId);
  return [building?.name, `tầng ${room.floor}`].filter(Boolean).join(', ');
}
