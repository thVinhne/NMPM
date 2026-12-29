import { expect, test } from '@playwright/test';
import { ACCOUNTS, expectMail, login, mailpitReady, openAs, openInQueue, submitRequest } from './helpers.js';

test('TC-12 + TC-17: gửi hồ sơ rồi được duyệt', async ({ page, browser }) => {
  test.setTimeout(150_000);
  await login(page, ACCOUNTS.NDK1);
  const code = await submitRequest(page, { equipment: { 'Máy chiếu': 1 } });

  const staff = await openAs(browser, ACCOUNTS.CB1);
  await openInQueue(staff, code);
  await expect(staff.getByText('Không xung đột', { exact: true })).toBeVisible();
  await staff.getByRole('button', { name: 'Duyệt và cấp phòng' }).click();
  await expect(staff.getByRole('dialog')).toContainText(code);
  await staff.getByRole('button', { name: 'Xác nhận duyệt' }).click();
  await expect(staff.getByText(`Đã duyệt hồ sơ và cấp phòng D101.`)).toBeVisible();

  await page.reload();
  await expect(page.getByText('Đã duyệt', { exact: true })).toBeVisible();
  await expect(page.getByText('D101 đã được cấp cho hồ sơ.')).toBeVisible();

  if (await mailpitReady()) {
    await expectMail(`Đã nhận hồ sơ mượn phòng – ${code}`);
    await expectMail(`Hồ sơ mượn phòng đã được duyệt – ${code}`);
  } else test.info().annotations.push({ type: 'bỏ qua', description: 'Mailpit chưa chạy nên không kiểm tra email' });
});
