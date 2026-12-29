import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { http, HttpResponse } from 'msw';
import { beforeEach, expect, it } from 'vitest';
import { fireEvent } from '@testing-library/react';
import { users } from '../../mocks/handlers/auth.js';
import { server } from '../../mocks/server.js';
import { api, fail, fromNow } from '../../test/fixtures.js';
import { renderApp } from '../../test/renderApp.jsx';
import { bookableDays, timeOptions } from '../../utils/bookingRules.js';

const room = (id, code, availability = 'FREE') => ({
  id, code, name: `Phòng ${code}`, buildingId: 1, floor: 1, capacity: 40, availability, equipment: [{ equipmentId: 1, name: 'Máy chiếu', quantity: 1 }],
});
const hold = { id: 5, roomId: 1, startsAt: fromNow(8), endsAt: fromNow(8.1), holdExpiresAt: fromNow(0.01), status: 'TEMP_HOLD', version: 1 };

beforeEach(() => sessionStorage.clear());

async function open() {
  renderApp('/search', users.APPLICANT);
  await screen.findByRole('heading', { name: 'Tra cứu và chọn phòng' });
  await screen.findByLabelText('Số lượng Máy chiếu');
  return userEvent.setup();
}
async function search(user, people = '30') {
  await user.type(screen.getByLabelText(/Số người/), people);
  await user.click(screen.getByRole('button', { name: 'Tìm phòng phù hợp' }));
}

// MH04 cũng hiện "Đang giữ phòng E101" trong một khung hình trước khi chuyển trang,
// nên phải chờ tới MH05 rồi mới tìm, nếu không sẽ vớ đúng dòng sắp bị gỡ.
async function expectHeldOnForm() {
  await screen.findByRole('heading', { name: 'Lập và gửi hồ sơ' });
  const banner = screen.getByText(/Đang giữ phòng E101/);
  expect(banner).toBeInTheDocument();
}

it('ô giờ chỉ có mốc 00 và 30 trong buổi', async () => {
  expect(timeOptions('MORNING')).toEqual(['07:30', '08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30']);
  const user = await open();
  await user.selectOptions(screen.getByLabelText(/Buổi/), 'AFTERNOON');
  const options = within(screen.getByLabelText(/Giờ bắt đầu/)).getAllByRole('option').map(({ value }) => value);
  expect([options[0], options.at(-1)]).toEqual(['13:00', '17:00']);
});

it.each([-1, 1])('ngày ngoài khoảng 7–14 ngày báo cạnh ô và không gọi API (%i)', async (side) => {
  const calls = api('post', '/api/room-search', { rooms: [] });
  const user = await open();
  const days = bookableDays();
  const edge = new Date(`${side < 0 ? days[0].iso : days.at(-1).iso}T00:00:00Z`);
  edge.setUTCDate(edge.getUTCDate() + side);
  fireEvent.change(screen.getByLabelText(/Ngày sử dụng/), { target: { value: edge.toISOString().slice(0, 10) } });
  await search(user);
  expect(screen.getByText(/phải cách ngày đặt từ 7 đến 14 ngày/)).toBeInTheDocument();
  expect(calls).toHaveLength(0);
});

it('giờ kết thúc sớm hơn 1 giờ báo lỗi và đưa con trỏ về ô đó', async () => {
  const user = await open();
  await user.selectOptions(screen.getByLabelText(/Giờ kết thúc/), '08:30');
  await search(user);
  expect(screen.getByText(/sau giờ bắt đầu ít nhất 1 giờ/)).toBeInTheDocument();
  expect(screen.getByLabelText(/Giờ kết thúc/)).toHaveFocus();
});

it('khóa nút trong lúc tìm và gửi đúng tiêu chí', async () => {
  let release;
  let body;
  server.use(http.post('/api/room-search', async ({ request }) => {
    body = await request.json();
    await new Promise((resolve) => { release = resolve; });
    return HttpResponse.json({ rooms: [room(1, 'D101')] });
  }));
  const user = await open();
  await user.type(screen.getByLabelText('Số lượng Máy chiếu'), '1');
  await search(user);
  expect(screen.getByRole('button', { name: 'Đang tìm phòng' })).toBeDisabled();
  await waitFor(() => expect(release).toBeDefined());
  release();
  expect(await screen.findByRole('listitem', { name: 'Phòng D101' })).toHaveTextContent('40 người');
  expect(body).toMatchObject({ dayPartCode: 'MORNING', attendeeCount: 30, equipment: [{ equipmentId: 1, quantity: 1 }] });
  expect(body).not.toHaveProperty('campusId');
});

it('không có phòng thì nêu nguyên nhân và giữ số người', async () => {
  api('post', '/api/room-search', { rooms: [], emptyReason: 'NO_CAPACITY' });
  const user = await open();
  await search(user, '500');
  expect(await screen.findByText(/Không có phòng đủ sức chứa/)).toBeInTheDocument();
  expect(screen.getByLabelText(/Số người/)).toHaveValue('500');
});

it('phòng Chưa xác định bị khóa nút chọn và có nút Thử lại', async () => {
  const calls = api('post', '/api/room-search', { rooms: [room(1, 'D101', 'UNDETERMINED'), room(2, 'E101')] });
  const user = await open();
  await search(user);
  const unknown = within(await screen.findByRole('listitem', { name: 'Phòng D101' }));
  expect(unknown.getByText('Chưa xác định')).toBeInTheDocument();
  expect(unknown.getByRole('button', { name: 'Chọn phòng' })).toBeDisabled();
  expect(within(screen.getByRole('listitem', { name: 'Phòng E101' })).getByRole('button', { name: 'Chọn phòng' })).toBeEnabled();
  await user.click(unknown.getByRole('button', { name: 'Thử lại' }));
  await waitFor(() => expect(calls).toHaveLength(2));
});

it('422 khi tìm hiện Chưa xác định và thử lại được', async () => {
  api('post', '/api/room-search', fail(422, 'UNDETERMINED'), { rooms: [room(1, 'D101')] });
  const user = await open();
  await search(user);
  await screen.findByText(/Chưa xác định/);
  await user.click(screen.getByRole('button', { name: 'Thử lại' }));
  expect(await screen.findByRole('listitem', { name: 'Phòng D101' })).toBeInTheDocument();
});

it('xác nhận giữ phòng thì mở trang lập hồ sơ', async () => {
  api('post', '/api/room-search', { rooms: [room(1, 'D101')] });
  const calls = api('post', '/api/holds', hold);
  const user = await open();
  await search(user);
  await user.click(await screen.findByRole('button', { name: 'Chọn phòng' }));
  expect(screen.getByRole('dialog', { name: 'Giữ phòng D101?' })).toHaveTextContent('08:00–10:00');
  await user.click(screen.getByRole('button', { name: 'Xác nhận giữ phòng' }));
  expect(await screen.findByRole('heading', { name: 'Lập và gửi hồ sơ' })).toBeInTheDocument();
  expect(calls[0].body).toMatchObject({ roomId: 1, attendeeCount: 30, equipment: [] });
});

it('phòng vừa bận thì tải lại danh sách và báo', async () => {
  const searches = api('post', '/api/room-search', { rooms: [room(1, 'D101')] }, { rooms: [room(2, 'E101')] });
  api('post', '/api/holds', fail(409, 'CONFLICT', { reason: 'ROOM_BUSY' }));
  const user = await open();
  await search(user);
  await user.click(await screen.findByRole('button', { name: 'Chọn phòng' }));
  await user.click(screen.getByRole('button', { name: 'Xác nhận giữ phòng' }));
  expect(await screen.findByText(/Phòng D101 vừa có người giữ/)).toBeInTheDocument();
  expect(await screen.findByRole('listitem', { name: 'Phòng E101' })).toBeInTheDocument();
  expect(searches).toHaveLength(2);
});

it('đang giữ phòng thì chuyển lượt giữ, không giữ thêm phòng thứ hai', async () => {
  sessionStorage.setItem('booking-draft-1', JSON.stringify({ hold: { ...hold, version: 4, room: room(1, 'D101'), attendeeCount: 30, equipment: [] } }));
  api('post', '/api/room-search', { rooms: [room(2, 'E101')] });
  const patches = api('patch', '/api/holds/5', { ...hold, roomId: 2, version: 5 });
  const user = await open();
  await search(user);
  await user.click(await screen.findByRole('button', { name: 'Chọn phòng' }));
  await user.click(screen.getByRole('button', { name: 'Xác nhận giữ phòng' }));
  await expectHeldOnForm();
  expect(patches[0].body).toMatchObject({ version: 4, roomId: 2 });
});

it('máy chủ báo ngày ngoài khoảng thì lỗi hiện đúng ô Ngày sử dụng', async () => {
  api('post', '/api/room-search', fail(400, 'VALIDATION_ERROR', { field: 'date', code: 'DATE_OUT_OF_RANGE' }));
  const user = await open();
  await search(user);
  expect(await screen.findByText(/phải cách ngày đặt từ 7 đến 14 ngày/)).toBeInTheDocument();
  expect(screen.getByLabelText(/Ngày sử dụng/)).toHaveAttribute('aria-invalid', 'true');
});

it('TC-07: sửa tiêu chí thành sai thì không để lại danh sách phòng cũ', async () => {
  api('post', '/api/room-search', { rooms: [room(1, 'D101')] });
  const user = await open();
  await search(user);
  await screen.findByRole('listitem', { name: 'Phòng D101' });
  fireEvent.change(screen.getByLabelText(/Ngày sử dụng/), { target: { value: '2020-01-01' } });
  await user.click(screen.getByRole('button', { name: 'Tìm phòng phù hợp' }));
  expect(screen.queryByRole('listitem', { name: 'Phòng D101' })).not.toBeInTheDocument();
});

it('lần đổi phòng trước mất phản hồi thì đổi lại được bằng phiên bản kế tiếp', async () => {
  sessionStorage.setItem('booking-draft-1', JSON.stringify({ hold: { ...hold, version: 4, room: room(1, 'D101'), attendeeCount: 30, equipment: [] } }));
  api('post', '/api/room-search', { rooms: [room(2, 'E101')] });
  const patches = api('patch', '/api/holds/5', fail(409, 'STALE_VERSION'), { ...hold, roomId: 2, version: 6 });
  const user = await open();
  await search(user);
  await user.click(await screen.findByRole('button', { name: 'Chọn phòng' }));
  await user.click(screen.getByRole('button', { name: 'Xác nhận giữ phòng' }));
  await expectHeldOnForm();
  expect(patches.map(({ body }) => body.version)).toEqual([4, 5]);
});
