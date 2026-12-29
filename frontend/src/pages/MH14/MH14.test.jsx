import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

const email = { id: 1, requestId: 7, requestCode: 'HS-7', kind: 'APPROVED', recipient: 'nguoidk01@example.com', status: 'UNSENT', attemptCount: 4, createdAt: '2026-12-10T02:06:00Z', nextAttemptAt: null, acceptedAt: null, lastError: 'SEND_FAILED' };

it('mặc định lọc Chưa gửi và Không xác định, xem thêm Đang chờ gửi được', async () => {
  const calls = api('get', '/api/emails', { items: [email] });
  renderApp('/admin/emails', users.ADMIN);
  const user = userEvent.setup();
  expect((await screen.findAllByRole('row'))[1]).toHaveTextContent(/HS-7.*Duyệt.*nguoidk01@example.com.*10\/12\/2026 09:06.*4.*Dịch vụ email báo lỗi/);
  expect(calls[0].url.searchParams.get('status')).toBe('UNSENT,UNKNOWN');
  await user.click(screen.getByRole('checkbox', { name: 'Đang chờ gửi' }));
  await waitFor(() => expect(calls.at(-1).url.searchParams.get('status')).toBe('UNSENT,UNKNOWN,PENDING'));
});

it('mở một email thấy từng lần thử, không có nút gửi lại', async () => {
  api('get', '/api/emails', { items: [email] });
  api('get', '/api/emails/1', {
    ...email, content: { requestCode: 'HS-7', activityName: 'Tọa đàm', roomCode: 'D101', roomName: 'Phòng D101' },
    attempts: [{ attemptNo: 1, startedAt: '2026-12-10T02:06:00Z', endedAt: '2026-12-10T02:06:05Z', result: 'ERROR', providerRequestId: 'req-1', error: 'SEND_FAILED' }],
  });
  renderApp('/admin/emails', users.ADMIN);
  await userEvent.setup().click(await screen.findByRole('button', { name: 'Xem các lần gửi HS-7' }));
  expect(await screen.findByRole('row', { name: /1 10\/12\/2026 09:06 Lỗi .* req-1/ })).toBeInTheDocument();
  expect(screen.getByText('Tọa đàm')).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'Xem hồ sơ' })).toHaveAttribute('href', '/requests/7?mode=readonly&email=1');
  expect(screen.queryByRole('button', { name: /Gửi lại/ })).not.toBeInTheDocument();
});
