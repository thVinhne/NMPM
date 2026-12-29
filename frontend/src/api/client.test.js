import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { errorBody } from '../mocks/handlers/auth.js';
import { server } from '../mocks/server.js';
import { apiFetch } from './client.js';

it('đổi phản hồi lỗi thành ApiError và đọc được reason', async () => {
  server.use(http.post('/api/holds', () => HttpResponse.json(
    errorBody('CONFLICT', 'Phòng đã có lịch', { reason: 'ROOM_BUSY' }), { status: 409 },
  )));
  await expect(apiFetch('/api/holds', { method: 'POST', body: {} }))
    .rejects.toMatchObject({ status: 409, code: 'CONFLICT', reason: 'ROOM_BUSY' });
});

it('trả null khi máy chủ trả 204', async () => {
  await expect(apiFetch('/api/auth/logout', { method: 'POST' })).resolves.toBeNull();
});

it('gửi body dạng JSON kèm Content-Type', async () => {
  server.use(http.post('/api/echo', async ({ request }) => HttpResponse.json({
    type: request.headers.get('content-type'), body: await request.json(),
  })));
  await expect(apiFetch('/api/echo', { method: 'POST', body: { a: 1 } }))
    .resolves.toEqual({ type: 'application/json', body: { a: 1 } });
});

it('báo NETWORK_ERROR khi mất kết nối', async () => {
  server.use(http.get('/api/rooms', () => HttpResponse.error()));
  await expect(apiFetch('/api/rooms')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
});

it('không vỡ khi lỗi không phải JSON', async () => {
  server.use(http.get('/api/rooms', () => new HttpResponse('Bad gateway', { status: 502 })));
  await expect(apiFetch('/api/rooms')).rejects.toMatchObject({ status: 502, code: 'UNAVAILABLE' });
});
