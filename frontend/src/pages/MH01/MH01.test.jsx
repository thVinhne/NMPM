import { screen, within } from '@testing-library/react';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { renderApp } from '../../test/renderApp.jsx';

it('khách thấy ba bước mượn phòng, 8 ngày đặt được và nút dẫn tới đăng nhập', async () => {
  renderApp('/');
  expect(await screen.findByRole('link', { name: 'Tra cứu và mượn phòng' })).toHaveAttribute('href', '/login');
  for (const name of ['Tìm phòng', 'Gửi hồ sơ', 'Xem kết quả']) expect(screen.getByRole('heading', { name })).toBeInTheDocument();
  expect(within(screen.getByRole('list', { name: 'Các ngày đặt được' })).getAllByRole('listitem')).toHaveLength(8);
});

it.each([['STAFF', 'Các bước xét duyệt'], ['ADMIN', 'Các bước chuẩn bị lịch phòng']])('%s thấy hướng dẫn của mình, không thấy ngày đặt phòng', async (role, title) => {
  renderApp('/', users[role]);
  expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
  expect(screen.queryByRole('list', { name: 'Các ngày đặt được' })).not.toBeInTheDocument();
});
