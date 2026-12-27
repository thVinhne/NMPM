import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { delay, http, HttpResponse } from 'msw';
import { expect, it } from 'vitest';
import { errorBody, users } from '../../mocks/handlers/auth.js';
import { server } from '../../mocks/server.js';
import { renderApp } from '../../test/renderApp.jsx';

async function submit(email = 'nguoidk01@example.com', password = 'Abc@12345') {
  await userEvent.type(await screen.findByLabelText(/Email/), email);
  await userEvent.type(screen.getByLabelText(/Mật khẩu/), password);
  await userEvent.click(screen.getByRole('button', { name: 'Đăng nhập' }));
}

function loginReplies(status, body) {
  server.use(http.post('/api/auth/login', () => HttpResponse.json(body, { status })));
}

it('TC-04: đúng thông tin thì mở trang chủ theo quyền', async () => {
  let signedIn = false;
  server.use(
    http.post('/api/auth/login', async () => { await delay(50); signedIn = true; return HttpResponse.json({ id: 1, fullName: 'A', role: 'APPLICANT' }); }),
    http.get('/api/auth/me', () => (signedIn ? HttpResponse.json(users.APPLICANT) : HttpResponse.json(errorBody('UNAUTHENTICATED', 'x'), { status: 401 }))),
  );
  renderApp('/login');
  await submit();
  expect(screen.getByRole('button', { name: 'Đang xử lý' })).toBeDisabled();
  expect(await screen.findByRole('heading', { name: 'Mượn phòng cho hoạt động' })).toBeInTheDocument();
});

it('TC-04: sai mật khẩu hiện thông báo chung', async () => {
  loginReplies(401, errorBody('UNAUTHENTICATED', 'Email hoặc mật khẩu chưa đúng'));
  renderApp('/login');
  await submit();
  expect(await screen.findByRole('alert')).toHaveTextContent('Email hoặc mật khẩu chưa đúng');
});

it('TC-05: tài khoản bị khóa được hướng dẫn liên hệ quản trị viên', async () => {
  loginReplies(403, errorBody('FORBIDDEN', 'Tài khoản bị khóa', { reason: 'ACCOUNT_LOCKED' }));
  renderApp('/login');
  await submit('khoa01@example.com');
  expect(await screen.findByRole('alert')).toHaveTextContent('liên hệ quản trị viên');
});

it('mất kết nối thì có nút Thử lại', async () => {
  server.use(http.post('/api/auth/login', () => HttpResponse.error()));
  renderApp('/login');
  await submit();
  expect(await screen.findByRole('button', { name: 'Thử lại' })).toBeInTheDocument();
});

it('bật và tắt hiện mật khẩu', async () => {
  renderApp('/login');
  const field = await screen.findByLabelText(/Mật khẩu/);
  expect(field).toHaveAttribute('type', 'password');
  await userEvent.click(screen.getByRole('button', { name: 'Hiện mật khẩu' }));
  expect(field).toHaveAttribute('type', 'text');
});
