import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api, requestDetail } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

it('giữ thứ tự máy chủ trả, tìm và lọc đúng tham số', async () => {
  const calls = api('get', '/api/staff/requests', { items: [requestDetail({ id: 7, code: 'HS-7' }), requestDetail({ id: 8, code: 'HS-8' })] });
  renderApp('/staff/requests', users.STAFF);
  const rows = await screen.findAllByRole('row');
  expect(rows[1]).toHaveTextContent('HS-7');
  expect(rows[2]).toHaveTextContent('HS-8');
  expect(screen.getByRole('link', { name: 'Mở hồ sơ HS-7' })).toHaveAttribute('href', '/staff/requests/7');
  const user = userEvent.setup();
  await user.type(screen.getByLabelText('Tìm hồ sơ'), 'tọa đàm');
  await user.type(screen.getByLabelText('Đơn vị'), 'CLB');
  await waitFor(() => expect(Object.fromEntries(calls.at(-1).url.searchParams)).toEqual({ query: 'tọa đàm', unitName: 'CLB' }));
});
