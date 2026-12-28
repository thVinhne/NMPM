import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { expect, it, vi } from 'vitest';
import { errorBody, users } from '../../mocks/handlers/auth.js';
import { server } from '../../mocks/server.js';
import { renderApp } from '../../test/renderApp.jsx';

// Dữ liệu của TC-03 trong PA04.
const input = [[/Họ tên/, 'Nguyễn Văn An'], [/Email/, 'moi01@example.com'], [/Số điện thoại/, '0901234567'], [/Đơn vị/, 'CLB Tin học']];

async function submit(password) {
  await screen.findByRole('heading', { name: 'Đăng ký tài khoản' });
  for (const [label, value] of input) await userEvent.type(screen.getByLabelText(label), value);
  await userEvent.type(screen.getByLabelText(/Mật khẩu/), password);
  await userEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
}

it('TC-03: mật khẩu yếu báo cạnh ô, giữ các ô khác và không gọi API', async () => {
  const called = vi.fn();
  server.use(http.post('/api/auth/register', () => { called(); return HttpResponse.json({}, { status: 201 }); }));
  renderApp('/register');
  await submit('abc12345');
  expect(screen.getByLabelText(/Mật khẩu/)).toBeInvalid();
  expect(screen.getByText(/Mật khẩu chưa đạt yêu cầu.*Ít nhất 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt/)).toBeInTheDocument();
  for (const [label, value] of input) expect(screen.getByLabelText(label)).toHaveValue(value);
  expect(called).not.toHaveBeenCalled();
});

it('TC-01: thành công thì hiện nút Đăng nhập', async () => {
  server.use(http.post('/api/auth/register', async ({ request }) => {
    expect(await request.json()).toEqual({ fullName: 'Nguyễn Văn An', email: 'moi01@example.com', phone: '0901234567', unitName: 'CLB Tin học', password: 'Abc@12345' });
    return HttpResponse.json({ id: 9 }, { status: 201 });
  }));
  renderApp('/register');
  await submit('Abc@12345');
  expect(await screen.findByRole('alert')).toHaveTextContent('Đã tạo tài khoản moi01@example.com');
});

it('TC-02: email đã dùng báo cạnh ô email', async () => {
  server.use(http.post('/api/auth/register', () => HttpResponse.json(errorBody('CONFLICT', 'Email đã được sử dụng'), { status: 409 })));
  renderApp('/register');
  await submit('Abc@12345');
  expect(await screen.findByText(/Email đã được sử dụng/)).toBeInTheDocument();
  expect(screen.getByLabelText(/Email/)).toBeInvalid();
});

it('mất kết nối rồi gửi lại gặp email đã dùng thì hướng dẫn đăng nhập', async () => {
  let calls = 0;
  server.use(http.post('/api/auth/register', () => {
    calls += 1;
    return calls === 1 ? HttpResponse.error() : HttpResponse.json(errorBody('CONFLICT', 'Email đã được sử dụng'), { status: 409 });
  }));
  renderApp('/register');
  await submit('Abc@12345');
  expect(await screen.findByRole('alert')).toHaveTextContent('chưa rõ tài khoản đã được tạo chưa');
  await userEvent.click(screen.getByRole('button', { name: 'Tạo tài khoản' }));
  expect(await screen.findByText(/Có thể tài khoản đã được tạo ở lần gửi trước/)).toBeInTheDocument();
});

it('người đã đăng nhập mở trang đăng ký thì về trang chủ', async () => {
  renderApp('/register', users.APPLICANT);
  expect(await screen.findByRole('heading', { name: 'Mượn phòng cho hoạt động' })).toBeInTheDocument();
});
