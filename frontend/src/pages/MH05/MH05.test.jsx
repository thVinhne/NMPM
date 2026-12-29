import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api, fail, fromNow, roomRef } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

const MINUTE = 1 / 1440;
const CREATED = { id: 7, code: 'HS-2026-12-00007', status: 'PENDING', version: 1 };

beforeEach(() => sessionStorage.clear());

async function open(minutesLeft = 15) {
  sessionStorage.setItem('booking-draft-1', JSON.stringify({
    hold: {
      id: 5, version: 1, startsAt: fromNow(8), endsAt: fromNow(8.1), holdExpiresAt: fromNow(minutesLeft * MINUTE),
      room: roomRef(1, 'E301'), attendeeCount: 30, equipment: [{ equipmentId: 1, quantity: 1 }],
    },
  }));
  renderApp('/request/new', users.APPLICANT);
  await screen.findByRole('heading', { name: 'Lập và gửi hồ sơ' });
  return userEvent.setup();
}
async function review(user) {
  await user.type(screen.getByLabelText(/Tên hoạt động/), 'Tọa đàm');
  await user.type(screen.getByLabelText(/Mục đích sử dụng/), 'Chia sẻ');
  await user.click(screen.getByRole('button', { name: 'Kiểm tra và gửi' }));
}

it('hiện phòng đang giữ, đồng hồ và điền sẵn đơn vị', async () => {
  await open();
  expect(screen.getByText(/Đang giữ phòng E301/)).toBeInTheDocument();
  expect(screen.getByRole('timer')).toHaveTextContent(/^1[45]:\d\d$/);
  expect(screen.getByLabelText(/Đơn vị/)).toHaveValue('CLB Tin học');
});

it('hết hạn giữ thì khóa gửi và cho chọn lại phòng, giữ nội dung', async () => {
  const user = await open(0.03);
  await review(user);
  expect(await screen.findByText(/Đã hết thời gian giữ phòng/, {}, { timeout: 4000 })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Gửi hồ sơ' })).toBeDisabled();
  await user.click(screen.getByRole('button', { name: 'Chọn lại phòng' }));
  expect(await screen.findByRole('heading', { name: 'Tra cứu và chọn phòng' })).toBeInTheDocument();
  expect(JSON.parse(sessionStorage.getItem('booking-draft-1')).form.activityName).toBe('Tọa đàm');
});

it('nội dung trống hoặc quá dài báo lỗi cạnh ô', async () => {
  const user = await open();
  await user.type(screen.getByLabelText(/Tên hoạt động/), '   ');
  await user.click(screen.getByLabelText(/Mục đích sử dụng/));
  await user.paste('a'.repeat(501));
  await user.click(screen.getByRole('button', { name: 'Kiểm tra và gửi' }));
  expect(screen.getByText('Nhập tên hoạt động')).toBeInTheDocument();
  expect(screen.getByText('Tối đa 500 ký tự (đang có 501)')).toBeInTheDocument();
  expect(screen.getByLabelText(/Tên hoạt động/)).toHaveFocus();
});

it('TC-12 nhấp đúp chỉ gửi một lần và hiện mã hồ sơ', async () => {
  const calls = api('post', '/api/requests', CREATED);
  const user = await open();
  await review(user);
  await user.dblClick(screen.getByRole('button', { name: 'Gửi hồ sơ' }));
  expect(await screen.findByRole('heading', { name: 'Đã tiếp nhận hồ sơ' })).toBeInTheDocument();
  expect(screen.getByText('HS-2026-12-00007')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Xem chi tiết hồ sơ' })).toHaveAttribute('href', '/requests/7');
  expect(calls).toHaveLength(1);
  expect(calls[0].body).toMatchObject({ holdId: 5, unitName: 'CLB Tin học', activityName: 'Tọa đàm', purpose: 'Chia sẻ' });
});

it('mất kết nối thì gửi lại bằng cùng mã thao tác', async () => {
  const calls = api('post', '/api/requests', 'NETWORK', CREATED);
  const user = await open();
  await review(user);
  await user.click(screen.getByRole('button', { name: 'Gửi hồ sơ' }));
  expect(await screen.findByText(/Mất kết nối. Hệ thống sẽ kiểm tra kết quả/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Kiểm tra lại' }));
  await screen.findByRole('heading', { name: 'Đã tiếp nhận hồ sơ' });
  expect(calls[1].body.operationId).toBe(calls[0].body.operationId);
});

it('máy chủ báo chỗ giữ hết hạn thì khóa gửi', async () => {
  api('post', '/api/requests', fail(409, 'CONFLICT', { reason: 'HOLD_EXPIRED' }));
  const user = await open();
  await review(user);
  await user.click(screen.getByRole('button', { name: 'Gửi hồ sơ' }));
  expect(await screen.findByText(/Chỗ giữ phòng không còn dùng được/)).toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Chọn lại phòng' }));
  await screen.findByRole('heading', { name: 'Tra cứu và chọn phòng' });
  expect(screen.queryByText(/Đang giữ phòng/)).not.toBeInTheDocument();
});

it('Bỏ đăng ký trả phòng sau khi xác nhận', async () => {
  const calls = api('delete', '/api/holds/5', null);
  const user = await open();
  await user.click(screen.getByRole('button', { name: 'Bỏ đăng ký' }));
  expect(calls).toHaveLength(0);
  await user.click(screen.getByRole('button', { name: 'Xác nhận bỏ đăng ký' }));
  await screen.findByRole('heading', { name: 'Tra cứu và chọn phòng' });
  await waitFor(() => expect(JSON.parse(sessionStorage.getItem('booking-draft-1')).hold).toBeNull());
  expect(calls).toHaveLength(1);
});

it('gửi được hồ sơ khi trình duyệt không có crypto.randomUUID (trang HTTP ngoài localhost)', async () => {
  const calls = api('post', '/api/requests', CREATED);
  const user = await open();
  await review(user);
  Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
  try {
    await user.click(screen.getByRole('button', { name: 'Gửi hồ sơ' }));
    expect(await screen.findByRole('heading', { name: 'Đã tiếp nhận hồ sơ' })).toBeInTheDocument();
  } finally {
    delete crypto.randomUUID;
  }
  expect(calls[0].body.operationId).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});
