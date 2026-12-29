import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { ROOMS } from '../../mocks/handlers/catalog.js';
import { api, fail } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

async function open(tab = 'rooms') {
  renderApp(`/admin/rooms?tab=${tab}`, users.ADMIN);
  await screen.findByRole('heading', { name: 'Phòng và lịch bận' });
  return userEvent.setup();
}
async function reduceCapacity(user) {
  api('get', '/api/rooms/1', { ...ROOMS[0], equipment: [{ equipmentId: 1, name: 'Máy chiếu', quantity: 1 }] });
  await user.click(await screen.findByRole('button', { name: 'Sửa D101' }));
  const capacity = await screen.findByLabelText(/Sức chứa/);
  await user.clear(capacity);
  await user.type(capacity, '50');
  await user.click(screen.getByRole('button', { name: 'Lưu phòng' }));
}

it('có đủ bảy thẻ và không có nút xóa phòng', async () => {
  await open();
  expect(screen.getAllByRole('tab').map((tab) => tab.textContent)).toEqual([
    'Phòng', 'Danh mục', 'Lịch học', 'Lịch thi', 'Khoảng chặn', 'Xác nhận lịch đầy đủ', 'Thời gian giữ chỗ',
  ]);
  await screen.findByText('D101');
  expect(screen.queryByRole('button', { name: /Xóa/ })).not.toBeInTheDocument();
});

it('trùng mã phòng báo cạnh ô mã', async () => {
  api('post', '/api/rooms', fail(409, 'CONFLICT'));
  const user = await open();
  await user.click(await screen.findByRole('button', { name: 'Thêm phòng' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.type(dialog.getByLabelText(/Mã phòng/), 'D101');
  await user.type(dialog.getByLabelText(/Tên phòng/), 'Phòng mới');
  await user.selectOptions(dialog.getByLabelText(/Tòa/), '1');
  await user.type(dialog.getByLabelText(/Tầng/), '1');
  await user.type(dialog.getByLabelText(/Sức chứa/), '40');
  await user.click(dialog.getByRole('button', { name: 'Lưu phòng' }));
  expect(await dialog.findByText('Mã phòng đã được dùng')).toBeInTheDocument();
});

it('ngừng sử dụng phòng cần lý do', async () => {
  api('get', '/api/rooms/1', { ...ROOMS[0], equipment: [] });
  const user = await open();
  await user.click(await screen.findByRole('button', { name: 'Sửa D101' }));
  const dialog = within(await screen.findByRole('dialog'));
  await user.selectOptions(dialog.getByLabelText(/Tình trạng/), 'OUT_OF_SERVICE');
  await user.click(dialog.getByRole('button', { name: 'Lưu phòng' }));
  expect(dialog.getByText('Nhập lý do ngừng sử dụng')).toBeInTheDocument();
});

it('xem trước, xác nhận lại khi số liệu đổi rồi hiện mã sự kiện', async () => {
  const previews = api('post', '/api/impact-preview', { invalidatedHolds: 1, pending: 1, approved: 0 });
  const saves = api('patch', '/api/rooms/1',
    fail(409, 'CONFLICT', { reason: 'IMPACT_CHANGED', impact: { invalidatedHolds: 1, pending: 1, approved: 1 } }),
    { ...ROOMS[0], capacity: 50, version: 2, impactEventId: 12 });
  const user = await open();
  await reduceCapacity(user);
  expect(await screen.findByText('1 chỗ giữ tạm không còn dùng được')).toBeInTheDocument();
  expect(screen.getByText('1 hồ sơ Chờ xử lý cần kiểm tra')).toBeInTheDocument();
  expect(previews[0].body).toMatchObject({ kind: 'ROOM', roomId: 1, endsAt: null, unsuitableFor: { capacity: 50 } });
  await user.click(screen.getByRole('button', { name: 'Xác nhận lưu' }));
  expect(await screen.findByText('1 hồ sơ Đã duyệt cần cán bộ xử lý')).toBeInTheDocument();
  expect(screen.getByText(/Số liệu vừa thay đổi/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Xác nhận lưu' }));
  expect(await screen.findByText(/\/staff\/incidents\?eventId=12/)).toBeInTheDocument();
  expect(saves[1].body.confirmedImpact).toEqual({ invalidatedHolds: 1, pending: 1, approved: 1 });
});

it('thiết bị chỉ có thao tác ngừng cho chọn mới', async () => {
  const calls = api('patch', '/api/equipment/1', { id: 1, name: 'Máy chiếu', active: false });
  const user = await open('catalog');
  await user.click(await screen.findByRole('button', { name: 'Ngừng cho chọn mới Máy chiếu' }));
  expect(await screen.findByText(/Đã ngừng cho chọn mới Máy chiếu/)).toBeInTheDocument();
  expect(calls[0].body).toEqual({ active: false });
});

it('khoảng chặn chỉ có hai loại, bắt buộc lý do, không sửa được khoảng chặn của sự cố', async () => {
  api('get', '/api/room-blocks', { items: [{ id: 1, roomId: 1, blockType: 'INCIDENT', reason: 'Mất điện', incidentId: 3, startsAt: '2027-01-04T01:00:00Z', endsAt: '2027-01-04T03:00:00Z', active: true, version: 1 }] });
  const user = await open('blocks');
  await screen.findByText('Sự cố: Mất điện');
  expect(screen.queryByRole('button', { name: /Sửa khoảng chặn/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Thêm khoảng chặn' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(within(dialog.getByLabelText(/Loại/)).getAllByRole('option').map((option) => option.textContent)).toEqual(['Bảo trì', 'Lý do khác']);
  await user.click(dialog.getByRole('button', { name: 'Lưu khoảng chặn' }));
  expect(dialog.getByText('Nhập lý do chặn phòng')).toBeInTheDocument();
});

it('thời gian giữ chỗ phải lớn hơn 0, cấu hình vừa đổi thì yêu cầu tải lại', async () => {
  api('get', '/api/config/hold-minutes', { valueMinutes: 15, version: 1 });
  const calls = api('put', '/api/config/hold-minutes', fail(409, 'STALE_VERSION'));
  const user = await open('hold');
  const input = await screen.findByLabelText(/Số phút giữ chỗ/);
  expect(input).toHaveValue('15');
  await user.clear(input);
  await user.type(input, '0');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(screen.getByText('Nhập số phút là số nguyên lớn hơn 0')).toBeInTheDocument();
  expect(calls).toHaveLength(0);
  await user.clear(input);
  await user.type(input, '20');
  await user.click(screen.getByRole('button', { name: 'Lưu' }));
  expect(await screen.findByRole('button', { name: 'Tải lại' })).toBeInTheDocument();
});

it('đổi cơ sở của tòa đang có cán bộ phụ trách thì hiện lý do của máy chủ, không báo trùng mã', async () => {
  api('patch', '/api/buildings/1', fail(409, 'CONFLICT', { reason: 'BUILDING_IN_SCOPE' }));
  const user = await open('catalog');
  await user.click(await screen.findByRole('button', { name: 'Sửa Dãy D' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.click(dialog.getByRole('button', { name: 'Lưu' }));
  expect(await dialog.findByText('Lỗi thử')).toBeInTheDocument();
  expect(dialog.queryByText('Mã hoặc tên đã được dùng.')).not.toBeInTheDocument();
});
