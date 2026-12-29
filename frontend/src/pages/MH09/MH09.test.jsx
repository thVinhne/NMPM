import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api, fail, fromNow, requestDetail, roomRef } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

const URL = '/api/staff/requests/7';
const FREE = { result: 'NO_CONFLICT', conflicts: [], suggestions: [] };
const approveButton = () => screen.getByRole('button', { name: 'Duyệt và cấp phòng' });

async function open(checks, ...details) {
  const calls = api('post', `${URL}/conflict-check`, ...checks);
  api('get', URL, ...(details.length ? details : [requestDetail()]));
  renderApp('/staff/requests/7', users.STAFF);
  await screen.findByRole('heading', { name: 'Kiểm tra và phân phòng' });
  return { user: userEvent.setup(), checks: calls };
}

it('TC-17 duyệt hồ sơ không xung đột', async () => {
  const calls = api('post', `${URL}/approve`, { id: 7, status: 'APPROVED', currentRoomId: 1, version: 4 });
  const { user } = await open([FREE], requestDetail(), requestDetail({ status: 'APPROVED', version: 4 }));
  await screen.findByText('Không xung đột');
  await waitFor(() => expect(approveButton()).toBeEnabled());
  await user.click(approveButton());
  expect(screen.getByRole('dialog')).toHaveTextContent(/HS-2026-12-00007.*D101/);
  await user.click(screen.getByRole('button', { name: 'Xác nhận duyệt' }));
  expect(await screen.findByText('Đã duyệt hồ sơ và cấp phòng D101.')).toBeInTheDocument();
  expect(await screen.findByText('Đã duyệt')).toBeInTheDocument();
  expect(calls[0].body).toEqual({ roomId: 1, version: 3 });
  expect(screen.queryByText(/Trạng thái email/)).not.toBeInTheDocument();
});

it('Chưa xác định khóa nút duyệt và kiểm tra lại được', async () => {
  const { user } = await open([{ result: 'UNDETERMINED', conflicts: [], suggestions: [] }, FREE]);
  await screen.findByText(/^Chưa xác định/);
  expect(approveButton()).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Kiểm tra lại lịch' }));
  await waitFor(() => expect(approveButton()).toBeEnabled());
});

it('xung đột thì nêu loại lịch và kiểm tra phòng gợi ý trước khi duyệt', async () => {
  const { user, checks } = await open([
    { result: 'CONFLICT', conflicts: [{ kind: 'EXAM', startsAt: fromNow(8), endsAt: fromNow(8.1) }], suggestions: [{ ...roomRef(5, 'F101'), capacity: 80, equipment: [] }] },
    FREE,
  ]);
  expect(await screen.findByText(/lịch thi/)).toBeInTheDocument();
  expect(approveButton()).toBeDisabled();
  await user.selectOptions(await screen.findByLabelText('Phòng sẽ cấp'), '5');
  await waitFor(() => expect(approveButton()).toBeEnabled());
  expect(checks[1].body).toEqual({ roomId: 5 });
});

it('phòng vừa bận lúc duyệt thì báo và tải lại', async () => {
  api('post', `${URL}/approve`, fail(409, 'CONFLICT', { reason: 'ROOM_BUSY' }));
  const { user } = await open([FREE]);
  await waitFor(() => expect(approveButton()).toBeEnabled());
  await user.click(approveButton());
  await user.click(screen.getByRole('button', { name: 'Xác nhận duyệt' }));
  expect(await screen.findByText(/Phòng vừa có lịch.*đã tải lại/)).toBeInTheDocument();
});

it('TC-21 từ chối bắt buộc có loại lý do và mô tả', async () => {
  const calls = api('post', `${URL}/reject`, { id: 7, status: 'REJECTED', version: 4 });
  const { user } = await open([FREE], requestDetail(), requestDetail({ status: 'REJECTED' }));
  await user.click(screen.getByRole('button', { name: 'Từ chối hồ sơ' }));
  await user.click(screen.getByRole('button', { name: 'Xác nhận từ chối' }));
  expect(screen.getByText('Nhập lý do từ chối')).toBeInTheDocument();
  expect(calls).toHaveLength(0);
  await user.selectOptions(screen.getByLabelText(/Loại lý do/), 'INVALID_INFO');
  await user.type(screen.getByLabelText(/Mô tả lý do/), 'Thiếu thông tin');
  await user.click(screen.getByRole('button', { name: 'Xác nhận từ chối' }));
  expect(await screen.findByText('Bị từ chối')).toBeInTheDocument();
  expect(calls[0].body).toEqual({ reasonType: 'INVALID_INFO', reason: 'Thiếu thông tin', version: 3 });
});

it('đã tới giờ bắt đầu thì khóa duyệt nhưng vẫn từ chối được', async () => {
  await open([FREE], requestDetail({ startsAt: fromNow(-0.01) }));
  await screen.findByText('Không xung đột');
  expect(approveButton()).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Từ chối hồ sơ' })).toBeEnabled();
});

it('hồ sơ ngoài phạm vi mở trang 403', async () => {
  api('get', URL, fail(403, 'FORBIDDEN'));
  renderApp('/staff/requests/7', users.STAFF);
  expect(await screen.findByRole('heading', { name: 'Không thể truy cập trang này' })).toBeInTheDocument();
});

it('phòng hiện tại không lặp trong danh sách khi máy chủ gợi ý lại nó', async () => {
  const suggestions = [{ ...roomRef(1, 'D101'), capacity: 70, equipment: [] }, { ...roomRef(5, 'F101'), capacity: 80, equipment: [] }];
  const { user } = await open([FREE, { result: 'CONFLICT', conflicts: [], suggestions }]);
  api('get', '/api/rooms', { items: [{ ...roomRef(6, 'G101'), capacity: 80, status: 'ACTIVE' }] });
  await screen.findByText('Không xung đột');
  await user.click(screen.getByRole('button', { name: 'Tìm phòng thay thế' }));
  await screen.findByRole('option', { name: /G101/ });
  await user.selectOptions(screen.getByLabelText('Phòng sẽ cấp'), '6');
  await screen.findByRole('option', { name: /F101.*gợi ý/ });
  expect(screen.getAllByRole('option', { name: /D101/ })).toHaveLength(1);
});
