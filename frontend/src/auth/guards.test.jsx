import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { apiFetch } from '../api/client.js';
import { errorBody, users } from '../mocks/handlers/auth.js';
import { server } from '../mocks/server.js';
import { renderApp } from '../test/renderApp.jsx';

it('khách mở trang cần quyền thì về trang đăng nhập', async () => {
  renderApp('/requests');
  expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
});

it('sai vai trò thì thấy trang 403', async () => {
  renderApp('/admin/rooms', users.APPLICANT);
  expect(await screen.findByRole('heading', { name: 'Không thể truy cập trang này' })).toBeInTheDocument();
});

it('đang mở trang mà API trả 401 thì về trang đăng nhập', async () => {
  renderApp('/search', users.APPLICANT);
  await screen.findByRole('heading', { name: 'Tra cứu và chọn phòng' });
  server.use(http.get('/api/equipment', () => HttpResponse.json(errorBody('UNAUTHENTICATED', 'x'), { status: 401 })));
  await apiFetch('/api/equipment').catch(() => {});
  expect(await screen.findByRole('heading', { name: 'Đăng nhập' })).toBeInTheDocument();
});

it.each([
  ['APPLICANT', ['Tra cứu phòng', 'Hồ sơ của tôi']],
  ['STAFF', ['Hồ sơ cần xử lý', 'Sự cố phòng']],
  ['ADMIN', ['Phòng và lịch bận', 'Quản lý tài khoản', 'Theo dõi email']],
])('trang chủ hiện đúng chức năng của %s', async (role, labels) => {
  renderApp('/', users[role]);
  for (const name of labels) {
    // Một liên kết trên thanh điều hướng, một nút ở trang chủ.
    await waitFor(() => expect(screen.getAllByRole('link', { name })).toHaveLength(2));
  }
});

it('không kết nối được máy chủ thì hiện trang 503', async () => {
  server.use(http.get('/api/auth/me', () => HttpResponse.error()));
  renderApp('/search');
  expect(await screen.findByRole('button', { name: 'Thử tải lại' })).toBeInTheDocument();
});

it('đường dẫn lạ hiện 404', async () => {
  renderApp('/khong-co');
  expect(await screen.findByRole('heading', { name: 'Không tìm thấy trang' })).toBeInTheDocument();
});

it('đăng xuất thì về trang chủ của khách', async () => {
  renderApp('/', users.APPLICANT);
  await userEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
  expect(await screen.findByRole('link', { name: 'Tra cứu và mượn phòng' })).toHaveAttribute('href', '/login');
});
