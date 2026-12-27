/** Mục điều hướng theo vai trò (PA03, Hình 6.1). MH01 và thanh điều hướng dùng chung. */
export const MENU = {
  APPLICANT: [
    { to: '/search', label: 'Tra cứu phòng' },
    { to: '/requests', label: 'Hồ sơ của tôi' },
  ],
  STAFF: [
    { to: '/staff/requests', label: 'Hồ sơ cần xử lý' },
    { to: '/staff/incidents', label: 'Sự cố phòng' },
  ],
  ADMIN: [
    { to: '/admin/rooms', label: 'Phòng và lịch bận' },
    { to: '/admin/accounts', label: 'Quản lý tài khoản' },
    { to: '/admin/emails', label: 'Theo dõi email' },
  ],
};
