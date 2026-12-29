import { expect } from '@playwright/test';

/** Tài khoản do scripts/e2e-seed.js tạo (bảng "Dữ liệu nền" của PA04). */
export const ACCOUNTS = {
  NDK1: { email: 'nguoidk01@example.com', password: 'Abc@12345' },
  NDK2: { email: 'nguoidk02@example.com', password: 'Abc@12345' },
  LOCKED: { email: 'khoa01@example.com', password: 'Abc@12345' },
  CB1: { email: 'canbo01@example.com', password: 'Canbo@123' },
  QTV1: { email: 'admin01@example.com', password: 'Admin@123' },
};

/** Ngày cách hôm nay `daysAhead` ngày theo giờ Việt Nam: '2026-12-14' */
export function nextBookableDate(daysAhead = 7) {
  return new Date(Date.now() + (daysAhead * 24 + 7) * 3_600_000).toISOString().slice(0, 10);
}

export async function fillLogin(page, { email, password }) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('textbox', { name: 'Mật khẩu' }).fill(password);
  await page.getByRole('button', { name: 'Đăng nhập', exact: true }).click();
}

export async function login(page, account) {
  await fillLogin(page, account);
  await expect(page.getByRole('button', { name: 'Đăng xuất' })).toBeVisible();
}

/** Mở một phiên trình duyệt riêng và đăng nhập. */
export async function openAs(browser, account) {
  const page = await (await browser.newContext()).newPage();
  await login(page, account);
  return page;
}

export async function searchRooms(page, { date = nextBookableDate(), slot = 'MORNING', from = '08:00', to = '10:00', people = 35, equipment = {} } = {}) {
  await page.goto('/search');
  await page.getByLabel('Ngày sử dụng').fill(date);
  await page.getByLabel('Buổi').selectOption(slot);
  await page.getByLabel('Giờ bắt đầu').selectOption(from);
  await page.getByLabel('Giờ kết thúc').selectOption(to);
  await page.getByLabel('Số người').fill(String(people));
  for (const [name, quantity] of Object.entries(equipment)) await page.getByLabel(`Số lượng ${name}`).fill(String(quantity));
  await page.getByRole('button', { name: 'Tìm phòng phù hợp' }).click();
}

export const roomRow = (page, code) => page.getByRole('listitem', { name: `Phòng ${code}` });

/** Giữ phòng rồi gửi hồ sơ, trả mã hồ sơ. `search` là tham số của searchRooms. */
export async function submitRequest(page, { room = 'D101', activityName = 'Sinh hoạt CLB tháng 12', ...search } = {}) {
  await searchRooms(page, search);
  await roomRow(page, room).getByRole('button', { name: 'Chọn phòng' }).click();
  await page.getByRole('button', { name: 'Xác nhận giữ phòng' }).click();
  await expect(page.getByText(`Đang giữ phòng ${room}`)).toBeVisible();
  await page.getByLabel('Đơn vị').fill('CLB Tin học');
  await page.getByLabel('Tên hoạt động').fill(activityName);
  await page.getByLabel('Mục đích sử dụng').fill('Họp ban chủ nhiệm và triển khai kế hoạch học kỳ tới');
  await page.getByRole('button', { name: 'Kiểm tra và gửi' }).click();
  await page.getByRole('button', { name: 'Gửi hồ sơ' }).click();
  await expect(page.getByRole('heading', { name: 'Đã tiếp nhận hồ sơ' })).toBeVisible();
  const code = await page.getByText(/^HS-\d{4}-\d{2}-\d{5,}$/).textContent();
  await page.getByRole('link', { name: 'Xem chi tiết hồ sơ' }).click();
  await expect(page.getByRole('heading', { name: activityName })).toBeVisible();
  return code;
}

export async function openInQueue(page, code) {
  await page.goto('/staff/requests');
  await page.getByRole('link', { name: `Mở hồ sơ ${code}` }).click();
}

const MAILPIT = 'http://localhost:8025/api/v1/messages';
export const mailpitReady = () => fetch(MAILPIT).then((response) => response.ok, () => false);

/** Worker quét 30 giây một lần nên chờ tối đa 45 giây. */
export async function expectMail(subject) {
  await expect.poll(async () => {
    const { messages } = await (await fetch(MAILPIT)).json();
    return messages.map((message) => message.Subject);
  }, { timeout: 45_000 }).toContain(subject);
}
