import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { expect, it } from 'vitest';
import { ErrorPage } from './index.jsx';

it.each([
  [403, 'Không thể truy cập trang này', 'link', 'Về trang chính'],
  [404, 'Không tìm thấy trang', 'link', 'Về trang chính'],
  [503, 'Hệ thống đang bảo trì', 'button', 'Thử tải lại'],
])('trang %i có đúng tiêu đề và nút', (code, title, role, action) => {
  render(<MemoryRouter><ErrorPage code={code} /></MemoryRouter>);
  expect(screen.getByRole('heading', { name: title })).toBeInTheDocument();
  expect(screen.getByRole(role, { name: action })).toBeInTheDocument();
});
