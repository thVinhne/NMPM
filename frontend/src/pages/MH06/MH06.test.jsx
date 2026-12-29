import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api, fromNow, requestDetail } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

it('hiện hồ sơ theo thứ tự máy chủ trả, kèm tình trạng phòng', async () => {
  api('get', '/api/requests', { items: [
    requestDetail({ id: 9, code: 'HS-9', status: 'APPROVED', needsManualHandling: true }), requestDetail({ id: 8, code: 'HS-8' }),
    requestDetail({ id: 7, code: 'HS-7', status: 'APPROVED', startsAt: fromNow(-1.1), endsAt: fromNow(-1) }),
  ] });
  renderApp('/requests', users.APPLICANT);
  const [, first, second, third] = await screen.findAllByRole('row');
  expect(first).toHaveTextContent(/HS-9.*Cần xử lý thủ công.*Đang bị ảnh hưởng/);
  expect(second).toHaveTextContent(/HS-8.*Chờ xử lý.*Đang giữ/);
  expect(third).toHaveTextContent(/HS-7.*Đã qua giờ sử dụng/);
});

it('chưa có hồ sơ thì dẫn tới Tra cứu phòng', async () => {
  api('get', '/api/requests', { items: [] });
  renderApp('/requests', users.APPLICANT);
  expect(await screen.findByRole('link', { name: 'Tìm phòng ngay' })).toHaveAttribute('href', '/search');
});

it('lọc theo trạng thái, không có kết quả thì đặt lại được', async () => {
  const calls = api('get', '/api/requests', { items: [requestDetail()] }, { items: [] }, { items: [requestDetail()] });
  renderApp('/requests', users.APPLICANT);
  const user = userEvent.setup();
  await screen.findByText('HS-2026-12-00007');
  await user.selectOptions(screen.getByLabelText('Trạng thái'), 'REJECTED');
  await user.click(await screen.findByRole('button', { name: 'Đặt lại bộ lọc' }));
  expect(calls[1].url.search).toBe('?status=REJECTED');
  await waitFor(() => expect(calls).toHaveLength(3));
  expect(await screen.findByText('HS-2026-12-00007')).toBeInTheDocument();
});
