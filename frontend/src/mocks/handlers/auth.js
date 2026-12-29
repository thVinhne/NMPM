import { http, HttpResponse } from 'msw';

export function errorBody(code, message, details) {
  return { error: { code, message, details, correlationId: '00000000-0000-4000-8000-000000000000' } };
}

export const users = {
  APPLICANT: { id: 1, email: 'nguoidk01@example.com', fullName: 'Người đăng ký 1', phone: '0900000000', defaultUnitName: 'CLB Tin học', role: 'APPLICANT' },
  STAFF: { id: 2, email: 'canbo01@example.com', fullName: 'Cán bộ 1', phone: '0900000000', defaultUnitName: null, role: 'STAFF' },
  ADMIN: { id: 3, email: 'admin01@example.com', fullName: 'Quản trị viên 1', phone: '0900000000', defaultUnitName: null, role: 'ADMIN' },
};

// Mặc định: chưa đăng nhập. Test nào cần khác thì dùng server.use(...).
export const authHandlers = [
  http.get('/api/auth/me', () => HttpResponse.json(errorBody('UNAUTHENTICATED', 'Vui lòng đăng nhập'), { status: 401 })),
  http.post('/api/auth/logout', () => new HttpResponse(null, { status: 204 })),
];
