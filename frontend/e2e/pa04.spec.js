import { expect, test } from '@playwright/test';
import { ACCOUNTS, fillLogin, login, nextBookableDate, openAs, openInQueue, roomRow, searchRooms, submitRequest } from './helpers.js';

// Các test case PA04 khác chạy được trên giao diện. Ngày tính từ hôm nay thay cho mốc 07/12/2026 của tài liệu.

test('TC-03: mật khẩu yếu báo cạnh ô và giữ các ô khác', async ({ page }) => {
  await page.goto('/register');
  await page.getByLabel('Họ tên').fill('Nguyễn Văn An');
  await page.getByLabel('Email').fill('moi01@example.com');
  await page.getByLabel('Số điện thoại').fill('0901234567');
  await page.getByLabel('Đơn vị').fill('CLB Tin học');
  const password = page.getByRole('textbox', { name: 'Mật khẩu' });
  await password.fill('abc12345');
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(page.getByText('Mật khẩu chưa đạt yêu cầu. Ít nhất 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt')).toBeVisible();
  await expect(page.getByLabel('Họ tên')).toHaveValue('Nguyễn Văn An');
  // TC-01: sửa mật khẩu thì tạo được, chứng tỏ lần trước chưa tạo tài khoản.
  await password.fill('Abc@12345');
  await page.getByRole('button', { name: 'Tạo tài khoản' }).click();
  await expect(page.getByText('Đã tạo tài khoản moi01@example.com.')).toBeVisible();
});

test('TC-05: tài khoản bị khóa không vào được', async ({ page }) => {
  await fillLogin(page, ACCOUNTS.LOCKED);
  await expect(page.getByText('Tài khoản đã bị khóa. Vui lòng liên hệ quản trị viên.')).toBeVisible();
  await page.goto('/requests');
  await expect(page).toHaveURL(/\/login$/);
});

test('TC-07: ngày sử dụng phải cách ngày đặt 7–14 ngày', async ({ page }) => {
  await login(page, ACCOUNTS.NDK1);
  const list = page.getByRole('list', { name: 'Danh sách phòng' });
  for (const days of [6, 15]) {
    await searchRooms(page, { date: nextBookableDate(days) });
    await expect(page.getByText(/phải cách ngày đặt từ 7 đến 14 ngày/)).toBeVisible();
    await expect(list).toHaveCount(0);
  }
  for (const days of [7, 14]) {
    await searchRooms(page, { date: nextBookableDate(days), slot: 'AFTERNOON', from: '13:00', to: '14:00' });
    await expect(list).toBeVisible();
  }
});

test('TC-09: lọc theo sức chứa, thiết bị và lịch trống', async ({ page, browser }) => {
  const date = nextBookableDate(9);
  const other = await openAs(browser, ACCOUNTS.NDK2);
  await submitRequest(other, { room: 'G101', date, from: '09:00', to: '10:30', people: 60 });
  await login(page, ACCOUNTS.NDK1);
  await searchRooms(page, { date, people: 45, equipment: { 'Máy chiếu': 1, Micro: 2 } });
  await expect(page.getByRole('list', { name: 'Danh sách phòng' }).getByRole('listitem')).toHaveCount(2);
  await expect(page.getByRole('list', { name: 'Danh sách phòng' }).getByRole('listitem').first()).toContainText('D101');
  await expect(roomRow(page, 'F101')).toBeVisible();
});

test('TC-10: hai người cùng giữ một phòng, chỉ một người được', async ({ browser }) => {
  const search = { date: nextBookableDate(10), people: 40 };
  const pages = await Promise.all([openAs(browser, ACCOUNTS.NDK1), openAs(browser, ACCOUNTS.NDK2)]);
  for (const page of pages) {
    await searchRooms(page, search);
    await roomRow(page, 'F101').getByRole('button', { name: 'Chọn phòng' }).click();
  }
  await Promise.all(pages.map((page) => page.getByRole('button', { name: 'Xác nhận giữ phòng' }).click()));
  const outcomes = await Promise.all(pages.map(async (page) => {
    const held = page.getByText('Đang giữ phòng F101');
    const refused = page.getByText(/Phòng F101 vừa có người giữ/);
    await expect(held.or(refused).first()).toBeVisible();
    return held.isVisible();
  }));
  expect(outcomes.filter(Boolean)).toHaveLength(1);
  const loser = pages[outcomes.indexOf(false)];
  await expect(roomRow(loser, 'D101')).toBeVisible();
  await expect(roomRow(loser, 'F101')).toHaveCount(0);
});

test('TC-14: không xem được hồ sơ của người khác', async ({ page, browser }) => {
  await login(page, ACCOUNTS.NDK1);
  await submitRequest(page, { date: nextBookableDate(11) });
  const other = await openAs(browser, ACCOUNTS.NDK2);
  await other.goto(page.url());
  await expect(other.getByRole('heading', { name: 'Không thể truy cập trang này' })).toBeVisible();
});

test('TC-18 + TC-23: trùng lịch thi tại mốc biên, cấp phòng khác, rồi đổi phòng vì sự cố', async ({ page, browser }) => {
  const date = nextBookableDate(12);
  await login(page, ACCOUNTS.NDK1);
  const code = await submitRequest(page, { date, from: '10:00', to: '11:30', equipment: { 'Máy chiếu': 1 } });

  const admin = await openAs(browser, ACCOUNTS.QTV1);
  await admin.goto('/admin/rooms?tab=exams');
  await admin.getByRole('button', { name: 'Thêm lịch thi' }).click();
  const exam = admin.getByRole('dialog');
  await exam.getByLabel('Phòng').selectOption({ label: 'D101 · Phòng D101' });
  await exam.getByLabel('Nội dung').fill('Thi cuối kỳ');
  await exam.getByLabel('Ngày').fill(date);
  await exam.getByLabel('Giờ bắt đầu').fill('08:00');
  await exam.getByLabel('Giờ kết thúc').fill('10:00');
  await exam.getByRole('button', { name: 'Lưu lịch thi' }).click();
  await expect(admin.getByText('1 hồ sơ Chờ xử lý cần kiểm tra')).toBeVisible();
  await admin.getByRole('button', { name: 'Xác nhận lưu' }).click();
  await expect(admin.getByText('Mã sự kiện:')).toBeVisible();

  const staff = await openAs(browser, ACCOUNTS.CB1);
  await openInQueue(staff, code);
  await expect(staff.getByText(/Trùng lịch thi: .*08:00–10:00/)).toBeVisible();
  await expect(staff.getByRole('button', { name: 'Duyệt và cấp phòng' })).toBeDisabled();
  const picker = staff.getByLabel('Phòng sẽ cấp');
  await expect(picker.locator('option')).toHaveText([/^D101/, /^E101.*40 người/, /^F101.*80 người/, /^G101.*80 người/]);
  await picker.selectOption({ index: 1 });
  await expect(staff.getByText('Không xung đột', { exact: true })).toBeVisible();
  await staff.getByRole('button', { name: 'Duyệt và cấp phòng' }).click();
  await staff.getByRole('button', { name: 'Xác nhận duyệt' }).click();
  await expect(staff.getByText('Đã duyệt hồ sơ và cấp phòng E101.')).toBeVisible();

  await staff.goto('/staff/incidents');
  await staff.getByRole('button', { name: 'Ghi nhận sự cố' }).click();
  const form = staff.getByRole('dialog');
  await form.getByLabel('Phòng').selectOption({ label: 'E101 · Phòng E101' });
  await form.getByLabel('Bắt đầu').fill(`${date}T07:30`);
  await form.getByLabel('Kết thúc').fill(`${date}T12:00`);
  await form.getByLabel('Lý do').fill('Mất điện');
  await form.getByRole('button', { name: 'Xác nhận ghi nhận' }).click();
  const card = staff.getByRole('article', { name: `Hồ sơ ${code}` });
  await expect(card).toContainText('Cần xử lý thủ công');
  await card.getByRole('button', { name: 'Đổi phòng' }).click();
  await card.getByLabel('Phòng sẽ cấp').selectOption({ label: 'F101 · Phòng F101 · 80 người · gợi ý' });
  await card.getByLabel('Lý do đổi phòng').fill('Mất điện');
  await card.getByRole('button', { name: 'Xác nhận đổi phòng' }).click();
  await staff.getByRole('button', { name: 'Lưu đổi phòng' }).click();
  await expect(staff.getByText(`Đã đổi hồ sơ ${code} từ phòng E101 sang F101. Hồ sơ vẫn Đã duyệt.`)).toBeVisible();

  await staff.getByRole('button', { name: 'Khôi phục phòng' }).click();
  await staff.getByRole('button', { name: 'Xác nhận khôi phục' }).click();
  await expect(staff.getByText(/Đã khôi phục phòng/)).toBeVisible();

  await page.reload();
  await expect(page.getByText('F101 đã được cấp cho hồ sơ.')).toBeVisible();
  await page.getByRole('tab', { name: 'Lịch sử xử lý' }).click();
  await expect(page.getByText('Từ phòng E101 sang phòng F101')).toBeVisible();
});

test('MH14: quản trị viên mở hồ sơ từ email rồi quay về', async ({ page, browser }) => {
  const applicant = await openAs(browser, ACCOUNTS.NDK1);
  const code = await submitRequest(applicant, { date: nextBookableDate(13), activityName: 'Tập huấn kỹ năng' });
  await login(page, ACCOUNTS.QTV1);
  await page.goto('/admin/emails');
  for (const status of ['Đang chờ gửi', 'Đang gửi', 'Đã tiếp nhận']) await page.getByRole('checkbox', { name: status }).check();
  await page.getByRole('button', { name: `Xem các lần gửi ${code}` }).click();
  await page.getByRole('link', { name: 'Xem hồ sơ' }).click();
  await expect(page.getByRole('heading', { name: 'Tập huấn kỹ năng' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Hủy hồ sơ' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Quay về Theo dõi email' }).click();
  await expect(page.getByRole('heading', { name: `Chi tiết các lần gửi · ${code}` })).toBeVisible();
});
