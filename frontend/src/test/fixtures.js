import { http, HttpResponse } from 'msw';
import { errorBody } from '../mocks/handlers/auth.js';
import { server } from '../mocks/server.js';

const DAY = 24 * 60 * 60 * 1000;
export const fromNow = (days) => new Date(Date.now() + days * DAY).toISOString();
export const roomRef = (id, code) => ({ id, code, name: `Phòng ${code}`, buildingId: 1, floor: 1 });

export function requestDetail(changes) {
  return {
    id: 7, code: 'HS-2026-12-00007', status: 'PENDING', unitName: 'CLB Tin học', activityName: 'Tọa đàm học tập', purpose: 'Chia sẻ',
    startsAt: fromNow(8), endsAt: fromNow(8.1), submittedAt: fromNow(-1), attendeeCount: 30, dayPartCode: 'MORNING',
    equipment: [{ equipmentId: 1, quantity: 1 }], currentRoom: roomRef(1, 'D101'), initialRoom: roomRef(1, 'D101'), needsManualHandling: false,
    rejectReasonType: null, rejectReason: null, version: 3, impacts: [],
    timeline: [{ action: 'SUBMIT', occurredAt: fromNow(-1), reason: null }],
    applicant: { id: 1, fullName: 'Người đăng ký 1', email: 'nguoidk01@example.com', phone: '0900000000' },
    ...changes,
  };
}

/**
 * Giả lập một API và ghi lại thân các lần gọi. `replies` dùng lần lượt, lần cuối được lặp lại.
 * Mỗi phần tử là dữ liệu trả về, hoặc fail(...) khi muốn trả lỗi.
 */
export function api(method, path, ...replies) {
  const calls = [];
  server.use(http[method](path, async ({ request }) => {
    const text = await request.text();
    calls.push({ body: text ? JSON.parse(text) : null, url: new URL(request.url) });
    const reply = replies[Math.min(calls.length, replies.length) - 1];
    if (reply === 'NETWORK') return HttpResponse.error();
    if (reply === undefined || reply === null) return new HttpResponse(null, { status: 204 });
    return reply.failure ? HttpResponse.json(reply.failure, { status: reply.status }) : HttpResponse.json(reply);
  }));
  return calls;
}
export const fail = (status, code, details) => ({ status, failure: errorBody(code, 'Lỗi thử', details) });
