import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api, fail } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

const staff = {
  id: 2, email: 'canbo01@example.com', fullName: 'Cán bộ 1', phone: '0900000000', defaultUnitName: null, role: 'STAFF', status: 'ACTIVE',
  createdAt: '2026-12-01T00:00:00Z', version: 5, scopes: [{ campusId: 1, buildingId: null }],
};
async function open(...details) {
  api('get', '/api/accounts', { items: [staff, { ...staff, id: 4, fullName: 'Người bị khóa', status: 'LOCKED', role: 'APPLICANT', scopes: [] }] });
  api('get', '/api/accounts/2', ...(details.length ? details : [staff]));
  renderApp('/admin/accounts', users.ADMIN);
  await screen.findByText('Người bị khóa');
  return userEvent.setup();
}

it('mỗi hàng ghi tên, email, vai trò và trạng thái', async () => {
  await open();
  const rows = screen.getAllByRole('row');
  expect(rows[1]).toHaveTextContent(/Cán bộ 1.*canbo01@example.com.*Cán bộ quản lý phòng.*Hoạt động/);
  expect(rows[2]).toHaveTextContent(/Người đăng ký.*Bị khóa/);
});

it('tạo cán bộ bắt buộc có phạm vi, trùng email báo cạnh ô', async () => {
  const calls = api('post', '/api/accounts', fail(409, 'CONFLICT'));
  const user = await open();
  await user.click(screen.getByRole('button', { name: 'Tạo tài khoản nội bộ' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.type(dialog.getByLabelText(/Họ tên/), 'Cán bộ 2');
  await user.type(dialog.getByLabelText(/Email/), 'canbo01@example.com');
  await user.type(dialog.getByLabelText(/Số điện thoại/), '0911');
  await user.type(dialog.getByLabelText(/Mật khẩu ban đầu/), 'Canbo@123');
  await user.click(dialog.getByRole('button', { name: 'Tạo tài khoản' }));
  expect(dialog.getByText('Chọn ít nhất một phạm vi cho cán bộ')).toBeInTheDocument();
  expect(calls).toHaveLength(0);
  await user.click(await dialog.findByRole('checkbox', { name: 'Dãy D' }));
  await user.click(dialog.getByRole('button', { name: 'Tạo tài khoản' }));
  expect(await dialog.findByText('Email này đã được sử dụng')).toBeInTheDocument();
  expect(calls[0].body.scopes).toEqual([{ campusId: 1, buildingId: 1 }]);
});

it('đổi sang vai trò khác cán bộ thì bỏ phạm vi', async () => {
  const calls = api('patch', '/api/accounts/2', { ...staff, role: 'ADMIN', scopes: [], version: 6 });
  const user = await open();
  await user.click(screen.getByRole('button', { name: 'Mở Cán bộ 1' }));
  await user.selectOptions(await screen.findByLabelText('Vai trò'), 'ADMIN');
  expect(screen.queryByText(/Phạm vi quản lý/)).not.toBeInTheDocument();
  await user.click(screen.getByRole('button', { name: 'Cập nhật quyền' }));
  await user.click(screen.getByRole('button', { name: 'Xác nhận cập nhật' }));
  expect(await screen.findByText('Đã lưu tài khoản Cán bộ 1.')).toBeInTheDocument();
  expect(calls[0].body).toEqual({ version: 5, role: 'ADMIN', scopes: [] });
});

it('hộp khóa ghi tên và ảnh hưởng tới phiên; tài khoản vừa đổi thì tải lại', async () => {
  api('post', '/api/accounts/2/lock', fail(409, 'STALE_VERSION'), { ...staff, status: 'LOCKED', version: 7 });
  const user = await open(staff, { ...staff, version: 6 });
  await user.click(screen.getByRole('button', { name: 'Mở Cán bộ 1' }));
  await user.click(await screen.findByRole('button', { name: 'Khóa tài khoản' }));
  expect(screen.getByRole('dialog')).toHaveTextContent(/Khóa tài khoản Cán bộ 1.*mọi phiên đăng nhập sẽ bị thu hồi/);
  await user.click(screen.getByRole('button', { name: 'Xác nhận khóa tài khoản' }));
  expect(await screen.findByText(/vừa được sửa ở nơi khác/)).toBeInTheDocument();
});
