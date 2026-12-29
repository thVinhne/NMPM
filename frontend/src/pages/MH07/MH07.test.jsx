import { cleanup, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api, fail, fromNow, requestDetail, roomRef } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

const URL = '/api/requests/7';
async function open(...replies) {
  api('get', URL, ...replies);
  renderApp('/requests/7', users.APPLICANT);
  await screen.findByRole('heading', { name: 'Tọa đàm học tập' });
  return userEvent.setup();
}
async function cancel(user) {
  await user.click(screen.getByRole('button', { name: 'Hủy hồ sơ' }));
  await user.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));
}

it('hiện các mốc xử lý kèm lý do', async () => {
  const user = await open(requestDetail({ status: 'REJECTED', rejectReasonType: 'OTHER', rejectReason: 'Trùng lịch', timeline: [
    { action: 'SUBMIT', occurredAt: fromNow(-2), reason: null },
    { action: 'ROOM_CHANGE', occurredAt: fromNow(-1.5), reason: 'Hỏng điện', oldRoom: roomRef(1, 'D101'), newRoom: roomRef(2, 'E101') },
    { action: 'REJECT', occurredAt: fromNow(-1), reason: 'Trùng lịch' },
  ] }));
  expect(screen.getByText(/không còn được giữ/)).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Hủy hồ sơ' })).not.toBeInTheDocument();
  await user.click(screen.getByRole('tab', { name: 'Lịch sử xử lý' }));
  expect(screen.getByText('Từ phòng D101 sang phòng E101')).toBeInTheDocument();
  expect(screen.getByText('Lý do: Trùng lịch')).toBeInTheDocument();
});

it('hồ sơ đã duyệt bị ảnh hưởng hiện nhãn và phòng', async () => {
  await open(requestDetail({ status: 'APPROVED', needsManualHandling: true, impacts: [
    { eventId: 3, room: roomRef(1, 'D101'), status: 'MONITORING', summary: 'Mất điện', recordedAt: fromNow(-1), resolvedAt: null, resolution: null },
  ] }));
  expect(screen.getByText('Cần xử lý thủ công')).toBeInTheDocument();
  expect(screen.getByText('Phòng D101 đang bị ảnh hưởng.')).toBeInTheDocument();
});

it('TC-15 hủy hồ sơ chờ xử lý', async () => {
  const calls = api('post', `${URL}/cancel`, { id: 7, status: 'CANCELLED', version: 4 });
  const user = await open(requestDetail(), requestDetail({ status: 'CANCELLED', version: 4 }));
  await user.click(screen.getByRole('button', { name: 'Hủy hồ sơ' }));
  expect(screen.getByRole('dialog')).toHaveTextContent('Hủy hồ sơ HS-2026-12-00007?');
  expect(screen.getByRole('dialog')).toHaveTextContent('lịch giữ sẽ được giải phóng');
  await user.type(screen.getByLabelText('Lý do (tùy chọn)'), 'Bận');
  await user.click(screen.getByRole('button', { name: 'Xác nhận hủy' }));
  expect(await screen.findByText('Đã hủy')).toBeInTheDocument();
  expect(calls[0].body).toEqual({ version: 3, reason: 'Bận' });
});

it('TC-16 còn dưới 24 giờ thì hướng dẫn liên hệ cán bộ, máy chủ từ chối hủy và hồ sơ vẫn Đã duyệt', async () => {
  api('post', `${URL}/cancel`, fail(403, 'FORBIDDEN', { reason: 'CANCEL_WINDOW_CLOSED' }));
  const user = await open(requestDetail({ status: 'APPROVED', startsAt: fromNow(0.5), endsAt: fromNow(0.6) }));
  expect(screen.getByText(/Còn dưới 24 giờ.*liên hệ cán bộ/)).toBeInTheDocument();
  await cancel(user);
  expect(await screen.findByText(/chỉ được tự hủy khi còn ít nhất 24 giờ/)).toBeInTheDocument();
  expect(screen.getByText('Đã duyệt')).toBeInTheDocument();
});

it('máy chủ báo quá hạn hủy thì hướng dẫn liên hệ cán bộ', async () => {
  api('post', `${URL}/cancel`, fail(403, 'FORBIDDEN', { reason: 'CANCEL_WINDOW_CLOSED' }));
  const user = await open(requestDetail({ status: 'APPROVED' }));
  await cancel(user);
  expect(await screen.findByText(/liên hệ cán bộ/)).toBeInTheDocument();
});

it('hồ sơ vừa đổi thì yêu cầu tải lại; tải lỗi thì báo bản cũ', async () => {
  api('post', `${URL}/cancel`, fail(409, 'STALE_VERSION'));
  const user = await open(requestDetail(), fail(500, 'INTERNAL'));
  await cancel(user);
  expect(await screen.findByText('Hồ sơ vừa được cập nhật. Tải thông tin mới để tiếp tục.')).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Tải lại' }));
  expect(await screen.findByText(/Thông tin đang hiện là bản cũ/)).toBeInTheDocument();
});

it('hồ sơ của người khác mở trang 403', async () => {
  api('get', URL, fail(403, 'FORBIDDEN'));
  renderApp('/requests/7', users.APPLICANT);
  expect(await screen.findByRole('heading', { name: 'Không thể truy cập trang này' })).toBeInTheDocument();
});

it('chế độ chỉ xem không có nút hủy', async () => {
  api('get', URL, requestDetail());
  renderApp('/requests/7?mode=readonly', users.ADMIN);
  await screen.findByRole('heading', { name: 'Tọa đàm học tập' });
  expect(screen.queryByRole('button', { name: 'Hủy hồ sơ' })).not.toBeInTheDocument();
});

it('quản trị viên mở từ MH14 xem đủ hồ sơ, quay về đúng email và không hủy được', async () => {
  api('get', URL, requestDetail());
  renderApp('/requests/7?mode=readonly&email=5', users.ADMIN);
  expect(await screen.findByRole('heading', { name: 'Tọa đàm học tập' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Quay về Theo dõi email' })).toHaveAttribute('href', '/admin/emails?id=5');
  expect(screen.queryByRole('button', { name: 'Hủy hồ sơ' })).not.toBeInTheDocument();
});

it('máy chủ trả 403 thì quản trị viên cũng thấy trang 403, không gọi API email', async () => {
  api('get', URL, fail(403, 'FORBIDDEN'));
  renderApp('/requests/7', users.ADMIN);
  expect(await screen.findByRole('heading', { name: 'Không thể truy cập trang này' })).toBeInTheDocument();
});

it('hồ sơ Chờ xử lý đã qua giờ vẫn hủy được, hồ sơ Đã duyệt thì không', async () => {
  await open(requestDetail({ startsAt: fromNow(-2), endsAt: fromNow(-1.9) }));
  expect(screen.getByRole('button', { name: 'Hủy hồ sơ' })).toBeInTheDocument();
  cleanup();
  await open(requestDetail({ status: 'APPROVED', startsAt: fromNow(-2), endsAt: fromNow(-1.9) }));
  expect(screen.queryByRole('button', { name: 'Hủy hồ sơ' })).not.toBeInTheDocument();
});
