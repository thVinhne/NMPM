import { http, HttpResponse } from 'msw';

const list = (items) => () => HttpResponse.json({ items });

export const ROOMS = [
  { id: 1, buildingId: 1, code: 'D101', name: 'Phòng D101', floor: 1, capacity: 70, status: 'ACTIVE', outOfServiceReason: null, version: 1 },
  { id: 2, buildingId: 1, code: 'E301', name: 'Phòng thảo luận', floor: 3, capacity: 40, status: 'ACTIVE', outOfServiceReason: null, version: 1 },
];

// Danh mục nhiều trang cùng cần. Test nào cần khác thì dùng server.use(...).
export const catalogHandlers = [
  http.get('/api/campuses', list([{ id: 1, code: 'LT', name: 'Linh Trung' }])),
  http.get('/api/buildings', list([{ id: 1, campusId: 1, code: 'D', name: 'Dãy D' }])),
  http.get('/api/equipment', list([{ id: 1, name: 'Máy chiếu', active: true }, { id: 2, name: 'Loa cũ', active: false }])),
  http.get('/api/rooms', list(ROOMS)),
];
