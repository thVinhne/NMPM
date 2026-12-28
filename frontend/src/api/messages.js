// Câu chữ tiếng Việt cho mã lỗi của máy chủ (PA03 mục 6.4.2).
const BY_REASON = {
  HOLD_EXPIRED: 'Đã hết thời gian giữ phòng. Chọn lại phòng để tiếp tục.',
  ROOM_BUSY: 'Phòng vừa có lịch trong khung giờ này. Chọn phòng khác.',
  ROOM_UNSUITABLE: 'Phòng không còn phù hợp với nhu cầu. Chọn phòng khác.',
  START_TIME_PASSED: 'Đã tới giờ bắt đầu sử dụng nên không thể thực hiện.',
  OPERATION_REUSED: 'Nội dung đã thay đổi so với lần gửi trước. Kiểm tra lại rồi gửi.',
  REQUEST_NOT_CANCELLABLE: 'Hồ sơ đã có kết quả nên không thể hủy.',
  CANCEL_WINDOW_CLOSED: 'Hồ sơ đã duyệt chỉ được tự hủy khi còn ít nhất 24 giờ. Vui lòng liên hệ cán bộ quản lý phòng.',
  REQUEST_NOT_PENDING: 'Hồ sơ đã có quyết định hoặc vừa bị hủy. Tải thông tin mới để tiếp tục.',
  BOOKING_INACTIVE: 'Lịch giữ phòng của hồ sơ không còn hiệu lực. Tải thông tin mới để tiếp tục.',
  REQUEST_NOT_AFFECTED: 'Hồ sơ không còn bị ảnh hưởng. Tải thông tin mới để tiếp tục.',
  INCIDENT_ALREADY_LINKED: 'Sự kiện này đã có sự cố được ghi nhận.',
  RESTORE_WINDOW_MISMATCH: 'Khoảng khôi phục phải nằm trong thời gian phòng gặp sự cố.',
};
// Máy chủ trả details.code khi thời gian đặt phòng sai quy tắc.
export const DATE_RULE = 'Ngày sử dụng phải cách ngày đặt từ 7 đến 14 ngày (từ 1 đến 2 tuần).';
export const TIME_RULE = 'Giờ kết thúc phải sau giờ bắt đầu ít nhất 1 giờ và nằm trong buổi đã chọn.';
const BY_RULE = {
  DATE_OUT_OF_RANGE: DATE_RULE,
  NOT_ON_STEP: 'Giờ bắt đầu và kết thúc phải ở phút 00 hoặc 30.',
  OUT_OF_DAY_PART: TIME_RULE, END_BEFORE_START: TIME_RULE, DURATION_TOO_SHORT: TIME_RULE,
};

const BY_CODE = {
  STALE_VERSION: 'Thông tin vừa được cập nhật ở nơi khác. Tải thông tin mới để tiếp tục.',
  UNDETERMINED: 'Chưa xác định được lịch phòng. Vui lòng kiểm tra lại.',
  VALIDATION_ERROR: 'Thông tin nhập chưa hợp lệ. Kiểm tra lại các ô.',
  FORBIDDEN: 'Tài khoản không có quyền với dữ liệu này.',
};

export function messageOf(error) {
  return BY_REASON[error.reason] ?? BY_RULE[error.details?.code] ?? BY_CODE[error.code] ?? error.message;
}

/** Như messageOf, dùng cho thao tác trên một hồ sơ (câu mẫu "Hồ sơ thay đổi" ở PA03 mục 6.4.2). */
export function requestMessageOf(error) {
  return error.code === 'STALE_VERSION' ? 'Hồ sơ vừa được cập nhật. Tải thông tin mới để tiếp tục.' : messageOf(error);
}
