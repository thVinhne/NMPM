import { expect, test } from '@playwright/test';
import { ACCOUNTS, login, openAs, openInQueue, submitRequest } from './helpers.js';

test('TC-20 + TC-21: từ chối phải có mô tả, người đăng ký thấy lý do', async ({ page, browser }) => {
  await login(page, ACCOUNTS.NDK1);
  const code = await submitRequest(page, { room: 'E101' });

  const staff = await openAs(browser, ACCOUNTS.CB1);
  await openInQueue(staff, code);
  await staff.getByRole('button', { name: 'Từ chối hồ sơ' }).click();
  await staff.getByLabel('Loại lý do').selectOption('INVALID_INFO');
  await staff.getByRole('button', { name: 'Xác nhận từ chối' }).click();
  await expect(staff.getByRole('dialog').getByText('Nhập lý do từ chối')).toBeVisible();

  await staff.getByLabel('Mô tả lý do').fill('Thiếu tên người phụ trách');
  await staff.getByRole('button', { name: 'Xác nhận từ chối' }).click();
  await expect(staff.getByText('Đã từ chối hồ sơ.')).toBeVisible();

  await page.reload();
  await expect(page.getByText('Bị từ chối', { exact: true })).toBeVisible();
  await expect(page.getByText('Thông tin sai/thiếu: Thiếu tên người phụ trách')).toBeVisible();
});
