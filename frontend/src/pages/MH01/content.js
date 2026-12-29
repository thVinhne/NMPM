// Nội dung trang chủ theo vai trò. Muốn đổi chữ thì chỉ cần sửa file này.
const BOOKING = {
  intro: 'Tìm phòng theo ngày giờ, sức chứa và thiết bị.',
  stepsTitle: 'Các bước mượn phòng',
  steps: [
    ['Tìm phòng', 'Nhập ngày, giờ, số người và thiết bị cần dùng. Chọn một phòng còn trống rồi xác nhận giữ phòng.'],
    ['Gửi hồ sơ', 'Điền đơn vị, tên hoạt động và mục đích sử dụng. Gửi trước khi hết thời gian giữ phòng để nhận mã hồ sơ.'],
    ['Xem kết quả', 'Cán bộ quản lý phòng xét duyệt. Kết quả được gửi qua email và hiện trong Hồ sơ của tôi.'],
  ],
  notesTitle: 'Cần biết trước khi đặt',
  notes: [
    ['Thời lượng', 'Ít nhất 1 giờ, nằm trọn trong một buổi. Giờ bắt đầu và kết thúc ở phút 00 hoặc 30.'],
    ['Giữ phòng', 'Phòng được giữ tạm trong lúc bạn điền hồ sơ, mặc định 15 phút.'],
    ['Hủy hồ sơ', 'Hồ sơ đã duyệt chỉ tự hủy được khi còn ít nhất 24 giờ trước giờ sử dụng.'],
  ],
  sideTitle: 'Trạng thái hồ sơ',
  side: [
    ['Chờ xử lý', 'Phòng đang được giữ, chờ cán bộ xét duyệt.', 'info'],
    ['Đã duyệt', 'Bạn được dùng phòng theo lịch đã cấp.', 'success'],
    ['Bị từ chối', 'Xem lý do trong chi tiết hồ sơ.', 'error'],
    ['Đã hủy', 'Phòng đã được trả lại.', 'default'],
  ],
};

export const CONTENT = {
  GUEST: BOOKING,
  APPLICANT: BOOKING,
  STAFF: {
    intro: 'Xét duyệt hồ sơ và xử lý sự cố của các phòng trong phạm vi được giao.',
    stepsTitle: 'Các bước xét duyệt',
    steps: [
      ['Mở hồ sơ', 'Chọn hồ sơ Chờ xử lý, xem nhu cầu, thời gian sử dụng và phòng đang giữ.'],
      ['Kiểm tra lịch', 'Kiểm tra lại lịch phòng. Nếu có xung đột, chọn một phòng thay thế được gợi ý.'],
      ['Duyệt hoặc từ chối', 'Duyệt để cấp phòng, hoặc từ chối kèm lý do. Người đăng ký nhận kết quả qua email.'],
    ],
    notesTitle: 'Khi phòng gặp sự cố',
    notes: [
      ['Ghi nhận', 'Chọn phòng và khoảng thời gian bị ảnh hưởng. Hệ thống chặn lịch phòng trong khoảng đó.'],
      ['Đổi phòng', 'Tìm phòng khác cùng khung giờ cho hồ sơ đã duyệt.'],
      ['Khôi phục', 'Cho dùng lại phòng khi sự cố đã được khắc phục.'],
    ],
    sideTitle: 'Kết quả kiểm tra lịch',
    side: [
      ['Không xung đột', 'Có thể duyệt và cấp phòng.', 'success'],
      ['Có xung đột', 'Phòng trùng lịch hoặc không còn phù hợp.', 'error'],
      ['Chưa xác định', 'Thiếu dữ liệu lịch nên chưa thể duyệt.', 'warning'],
    ],
  },
  ADMIN: {
    intro: 'Quản lý phòng, lịch bận, tài khoản và theo dõi email.',
    stepsTitle: 'Các bước chuẩn bị lịch phòng',
    steps: [
      ['Cập nhật phòng', 'Nhập tòa, sức chứa và số lượng thiết bị của từng phòng.'],
      ['Nhập lịch bận', 'Thêm lịch học, lịch thi và các khoảng chặn phòng vì bảo trì.'],
      ['Xác nhận lịch đầy đủ', 'Đánh dấu từng ngày đã nhập đủ lịch để người đăng ký tìm được phòng.'],
    ],
    notesTitle: 'Cần lưu ý',
    notes: [
      ['Thay đổi có ảnh hưởng', 'Xem trước số chỗ giữ và hồ sơ bị ảnh hưởng rồi mới xác nhận lưu.'],
      ['Tài khoản cán bộ', 'Gán cơ sở hoặc tòa để cán bộ xử lý được hồ sơ.'],
      ['Email chưa gửi được', 'Hệ thống tự thử lại tối đa 3 lần. Sau đó cần liên hệ người nhận.'],
    ],
    sideTitle: 'Tình trạng lịch của phòng',
    side: [
      ['Đã đủ lịch', 'Người đăng ký tìm và giữ được phòng.', 'success'],
      ['Chưa xác định', 'Ngày chưa được xác nhận nên chưa cho giữ phòng.', 'warning'],
    ],
  },
};
