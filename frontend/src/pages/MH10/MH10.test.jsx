import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api, fail, fromNow, requestDetail, roomRef } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

const incident = { id: 3, eventId: 12, room: roomRef(1, 'D101'), startsAt: fromNow(7), endsAt: fromNow(9), description: 'Mất điện', status: 'UNRESOLVED', recordedAt: fromNow(-1), resolvedAt: null, version: 2 };
const impact = { eventId: 12, requestId: 7, requestCode: 'HS-7', requestStatus: 'APPROVED', room: roomRef(1, 'D101'), startsAt: fromNow(8), endsAt: fromNow(8.1), summary: 'Mất điện', status: 'MONITORING' };

async function open({ incidents = [incident], impacts = [[impact]], route = '/staff/incidents' } = {}) {
  api('get', '/api/incidents', { items: incidents });
  const impactCalls = api('get', '/api/impacts', ...impacts.map((items) => ({ items })));
  renderApp(route, users.STAFF);
  await screen.findByRole('heading', { name: 'Sự cố phòng' });
  return { user: userEvent.setup(), impactCalls };
}
async function chooseRoom(user) {
  api('get', '/api/staff/requests/7', requestDetail({ code: 'HS-7', status: 'APPROVED' }));
  api('post', '/api/staff/requests/7/conflict-check',
    { result: 'CONFLICT', conflicts: [{ kind: 'BLOCK', startsAt: fromNow(7), endsAt: fromNow(9) }], suggestions: [{ ...roomRef(5, 'F101'), capacity: 80 }] },
    { result: 'NO_CONFLICT', conflicts: [], suggestions: [] });
  await user.click(await screen.findByRole('button', { name: 'Đổi phòng' }));
  await user.selectOptions(await screen.findByLabelText('Phòng sẽ cấp'), '5');
  await user.click(await screen.findByRole('button', { name: 'Xác nhận đổi phòng' }));
  expect(screen.getByText('Nhập lý do đổi phòng')).toBeInTheDocument();
  await user.type(screen.getByLabelText(/Lý do đổi phòng/), 'Mất điện');
  await user.click(screen.getByRole('button', { name: 'Xác nhận đổi phòng' }));
  expect(screen.getByRole('dialog')).toHaveTextContent(/Phòng cũ: D101.*Phòng mới: F101/);
  await user.click(screen.getByRole('button', { name: 'Lưu đổi phòng' }));
}

it('hiện sự cố và sự kiện từ MH11 kể cả khi không có sự cố đi kèm', async () => {
  const { impactCalls } = await open({ incidents: [], route: '/staff/incidents?eventId=12' });
  expect(await screen.findByRole('article', { name: 'Hồ sơ HS-7' })).toHaveTextContent('Cần xử lý thủ công');
  expect(screen.getByText(/chưa có sự cố kèm theo/)).toBeInTheDocument();
  expect(impactCalls[0].url.search).toBe('?eventId=12');
});

it('ghi nhận sự cố kiểm tra từng ô, chấp nhận khi không ai bị ảnh hưởng', async () => {
  const calls = api('post', '/api/incidents', { incidentId: 4, eventId: 13, impact: { invalidatedHolds: 0, pendingRequestIds: [], approvedRequestIds: [] } });
  const { user } = await open({ impacts: [[]] });
  await user.click(screen.getByRole('button', { name: 'Ghi nhận sự cố' }));
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByRole('option', { name: /D101/ });
  await user.selectOptions(dialog.getByLabelText(/Phòng/), '1');
  fireEvent.change(dialog.getByLabelText(/Bắt đầu/), { target: { value: '2027-01-04T10:00' } });
  fireEvent.change(dialog.getByLabelText(/Kết thúc/), { target: { value: '2027-01-04T09:00' } });
  await user.click(dialog.getByRole('button', { name: 'Xác nhận ghi nhận' }));
  expect(dialog.getByText('Thời điểm kết thúc phải sau thời điểm bắt đầu')).toBeInTheDocument();
  expect(dialog.getByText('Nhập lý do')).toBeInTheDocument();
  fireEvent.change(dialog.getByLabelText(/Kết thúc/), { target: { value: '2027-01-04T12:00' } });
  await user.type(dialog.getByLabelText(/Lý do/), 'Hỏng máy lạnh');
  await user.click(dialog.getByRole('button', { name: 'Xác nhận ghi nhận' }));
  expect(await screen.findByText(/Đã ghi nhận sự cố/)).toBeInTheDocument();
  expect(calls[0].body).toEqual({ roomId: 1, startsAt: '2027-01-04T03:00:00.000Z', endsAt: '2027-01-04T05:00:00.000Z', description: 'Hỏng máy lạnh' });
});

it('đổi phòng cho hồ sơ đã duyệt', async () => {
  const calls = api('post', '/api/impacts/7/change-room', { id: 7, status: 'APPROVED', currentRoomId: 5, version: 4 });
  const { user } = await open({ impacts: [[impact], []] });
  await chooseRoom(user);
  expect(await screen.findByText(/từ phòng D101 sang F101. Hồ sơ vẫn Đã duyệt/)).toBeInTheDocument();
  expect(calls[0].body).toEqual({ newRoomId: 5, reason: 'Mất điện', version: 3 });
});

it('phòng mới vừa bận thì quay về chọn phòng và giữ nhãn', async () => {
  api('post', '/api/impacts/7/change-room', fail(409, 'CONFLICT', { reason: 'ROOM_BUSY' }));
  const { user } = await open();
  await chooseRoom(user);
  expect(await screen.findByText(/Phòng vừa có lịch/)).toBeInTheDocument();
  // Chờ trang kiểm tra lại xong phòng hiện tại rồi mới kết thúc, để không còn lời gọi dở dang.
  expect(await screen.findByText('Không xung đột')).toBeInTheDocument();
  expect(screen.getByText('Cần xử lý thủ công')).toBeInTheDocument();
  expect(screen.getByLabelText('Phòng sẽ cấp')).toBeInTheDocument();
});

it('khôi phục phòng hiện kết quả từng hồ sơ', async () => {
  const calls = api('post', '/api/incidents/3/restore', { id: 3, status: 'RESOLVED', version: 3, results: [{ requestId: 7, resolution: 'RESTORED' }, { requestId: 8, resolution: 'MONITORING' }] });
  const { user } = await open();
  await screen.findByRole('article', { name: 'Hồ sơ HS-7' });
  await user.click(await screen.findByRole('button', { name: 'Khôi phục phòng' }));
  await user.click(screen.getByRole('button', { name: 'Xác nhận khôi phục' }));
  expect(await screen.findByText(/HS-7: dùng lại phòng bình thường/)).toBeInTheDocument();
  expect(screen.getByText(/Hồ sơ số 8: vẫn cần xử lý/)).toBeInTheDocument();
  await waitFor(() => expect(calls[0].body.version).toBe(2));
});

it('mở sự kiện bằng mã do quản trị viên chuyển, ô phòng được điền sẵn khi ghi nhận', async () => {
  const { user, impactCalls } = await open({ incidents: [] });
  await user.type(screen.getByLabelText('Mã sự kiện do quản trị viên chuyển'), '12');
  await user.click(screen.getByRole('button', { name: 'Mở sự kiện' }));
  expect(await screen.findByText(/Đang xem sự kiện số 12/)).toBeInTheDocument();
  await waitFor(() => expect(impactCalls.at(-1).url.search).toBe('?eventId=12'));
  await screen.findByRole('article', { name: 'Hồ sơ HS-7' });
  await user.click(screen.getByRole('button', { name: 'Ghi nhận sự cố' }));
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByRole('option', { name: /D101/ });
  expect(dialog.getByLabelText(/Phòng/)).toHaveValue('1');
});

it('ghi nhận sự cố ở phòng ngoài phạm vi báo cạnh ô Phòng', async () => {
  api('post', '/api/incidents', fail(403, 'FORBIDDEN'));
  const { user } = await open({ impacts: [[]] });
  await user.click(screen.getByRole('button', { name: 'Ghi nhận sự cố' }));
  const dialog = within(screen.getByRole('dialog'));
  await dialog.findByRole('option', { name: /D101/ });
  await user.selectOptions(dialog.getByLabelText(/Phòng/), '1');
  fireEvent.change(dialog.getByLabelText(/Bắt đầu/), { target: { value: '2027-01-04T10:00' } });
  fireEvent.change(dialog.getByLabelText(/Kết thúc/), { target: { value: '2027-01-04T12:00' } });
  await user.type(dialog.getByLabelText(/Lý do/), 'Hỏng');
  await user.click(dialog.getByRole('button', { name: 'Xác nhận ghi nhận' }));
  expect(await dialog.findByText(/nằm ngoài phạm vi được giao/)).toBeInTheDocument();
});

it('hồ sơ đã qua giờ sử dụng thì không còn nút đổi phòng', async () => {
  await open({ impacts: [[{ ...impact, startsAt: fromNow(-2), endsAt: fromNow(-1.9) }]] });
  const card = await screen.findByRole('article', { name: 'Hồ sơ HS-7' });
  expect(within(card).queryByRole('button', { name: 'Đổi phòng' })).not.toBeInTheDocument();
  expect(card).toHaveTextContent('Đã qua giờ sử dụng nên không đổi phòng được.');
});
