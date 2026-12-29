import { fireEvent, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { users } from '../../mocks/handlers/auth.js';
import { api, fail } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';

const NO_IMPACT = { invalidatedHolds: 0, pending: 0, approved: 0 };
const item = { id: 1, roomId: 1, kind: 'CLASS', content: 'Cơ sở dữ liệu', startsAt: '2027-01-04T00:30:00Z', endsAt: '2027-01-04T02:10:00Z', active: true, version: 2 };

async function open(tab) {
  renderApp(`/admin/rooms?tab=${tab}`, users.ADMIN);
  await screen.findByRole('heading', { name: 'Phòng và lịch bận' });
  await screen.findByRole('option', { name: /D101/ });
  return userEvent.setup();
}

it('nhập theo tiết, lặp theo tuần và quy đổi ra giờ', async () => {
  api('get', '/api/schedules', { items: [] });
  api('post', '/api/impact-preview', NO_IMPACT);
  const calls = api('post', '/api/schedules', { items: [item, { ...item, id: 2 }, { ...item, id: 3 }] });
  const user = await open('classes');
  await user.click(screen.getByRole('button', { name: 'Thêm lịch học' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.selectOptions(dialog.getByLabelText(/Phòng/), '1');
  await user.type(dialog.getByLabelText(/Nội dung/), 'Cơ sở dữ liệu');
  fireEvent.change(dialog.getByLabelText(/Ngày/), { target: { value: '2027-01-04' } });
  await user.selectOptions(dialog.getByLabelText(/Nhập theo/), 'THEORY');
  await user.clear(dialog.getByLabelText(/Số tuần lặp lại/));
  await user.type(dialog.getByLabelText(/Số tuần lặp lại/), '3');
  await user.click(dialog.getByRole('button', { name: 'Lưu lịch học' }));
  expect(await screen.findByText('Đã thêm 3 buổi lịch học.')).toBeInTheDocument();
  expect(calls[0].body).toMatchObject({ kind: 'CLASS', roomId: 1, repeatWeeks: 3, startsAt: '2027-01-04T00:30:00.000Z', endsAt: '2027-01-04T02:10:00.000Z' });
});

it('giờ sai chỉ rõ ô cần sửa', async () => {
  api('get', '/api/schedules', { items: [] });
  const user = await open('exams');
  await user.click(screen.getByRole('button', { name: 'Thêm lịch thi' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.change(dialog.getByLabelText(/Giờ kết thúc/), { target: { value: '07:00' } });
  await user.click(dialog.getByRole('button', { name: 'Lưu lịch thi' }));
  expect(dialog.getByText('Giờ kết thúc phải sau giờ bắt đầu')).toBeInTheDocument();
  expect(dialog.getByText('Chọn ngày')).toBeInTheDocument();
});

it('ngừng áp dụng giữ lại dòng', async () => {
  api('get', '/api/schedules', { items: [item] }, { items: [{ ...item, active: false }] });
  const calls = api('patch', '/api/schedules/1', { ...item, active: false });
  const user = await open('classes');
  await user.click(await screen.findByRole('button', { name: 'Ngừng áp dụng Cơ sở dữ liệu' }));
  await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Ngừng áp dụng' }));
  expect(await screen.findByRole('cell', { name: 'Ngừng áp dụng' })).toBeInTheDocument();
  expect(screen.getByText('Cơ sở dữ liệu')).toBeInTheDocument();
  expect(calls[0].body).toEqual({ version: 2, active: false });
});

it('ngày chưa ai xác nhận mở với hai ô trống rồi lưu được', async () => {
  api('get', '/api/schedule-coverage', fail(404, 'NOT_FOUND'));
  const calls = api('put', '/api/schedule-coverage', {});
  const user = await open('coverage');
  await user.selectOptions(screen.getByLabelText('Phòng'), '1');
  fireEvent.change(screen.getByLabelText('Ngày'), { target: { value: '2027-01-04' } });
  await user.click(await screen.findByRole('checkbox', { name: /Lịch học/ }));
  await user.click(screen.getByRole('checkbox', { name: /Lịch thi/ }));
  await user.click(screen.getByRole('button', { name: 'Lưu xác nhận' }));
  expect(await screen.findByText('Đã lưu xác nhận.')).toBeInTheDocument();
  expect(calls[0].body).toEqual({ roomId: 1, date: '2027-01-04', classComplete: true, examComplete: true });
});

it('lịch lặp ảnh hưởng nhiều tuần thì hiện đủ mã sự kiện', async () => {
  api('get', '/api/schedules', { items: [] });
  api('post', '/api/impact-preview', { ...NO_IMPACT, approved: 2 });
  api('post', '/api/schedules', { impactEventId: 21, items: [{ ...item, impactEventId: 21 }, { ...item, id: 2, impactEventId: 22 }] });
  const user = await open('exams');
  await user.click(screen.getByRole('button', { name: 'Thêm lịch thi' }));
  const dialog = within(screen.getByRole('dialog'));
  await user.selectOptions(dialog.getByLabelText(/Phòng/), '1');
  await user.type(dialog.getByLabelText(/Nội dung/), 'Thi');
  fireEvent.change(dialog.getByLabelText(/Ngày/), { target: { value: '2027-01-04' } });
  await user.click(dialog.getByRole('button', { name: 'Lưu lịch thi' }));
  await user.click(await screen.findByRole('button', { name: 'Xác nhận lưu' }));
  expect(await screen.findByText(/eventId=21/)).toBeInTheDocument();
  expect(screen.getByText(/eventId=22/)).toBeInTheDocument();
});
