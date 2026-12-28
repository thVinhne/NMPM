/** Mục điều hướng theo vai trò (PA03, Hình 6.1). MH01 và thanh điều hướng dùng chung. */
export const MENU = {
  APPLICANT: [
    { to: '/search', label: 'Tra cứu phòng', description: 'Nhập nhu cầu, xem phòng còn trống và giữ phòng.' },
    { to: '/requests', label: 'Hồ sơ của tôi', description: 'Tìm và xem lại hồ sơ đã gửi.' },
  ],
  STAFF: [
    { to: '/staff/requests', label: 'Hồ sơ cần xử lý', description: 'Xem hồ sơ Chờ xử lý trong phạm vi được giao.' },
    { to: '/staff/incidents', label: 'Sự cố phòng', description: 'Ghi nhận sự cố, đổi phòng cho hồ sơ đã duyệt hoặc cho dùng lại phòng.' },
  ],
  ADMIN: [
    { to: '/admin/rooms', label: 'Phòng và lịch bận', description: 'Cập nhật phòng, lịch học, lịch thi, khoảng chặn và thời gian giữ chỗ.' },
    { to: '/admin/accounts', label: 'Quản lý tài khoản', description: 'Tạo tài khoản nội bộ, đổi quyền, khóa hoặc mở khóa tài khoản.' },
    { to: '/admin/emails', label: 'Theo dõi email', description: 'Xem email chưa gửi được hoặc chưa rõ kết quả.' },
  ],
};
