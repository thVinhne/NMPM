import { expect, test } from '@playwright/test';
import { ACCOUNTS, login, roomRow, searchRooms, submitRequest } from './helpers.js';

test('TC-15: hủy hồ sơ Chờ xử lý thì phòng trống trở lại', async ({ page }) => {
  const slot = { slot: 'AFTERNOON', from: '14:00', to: '16:00' };
  await login(page, ACCOUNTS.NDK1);
  await submitRequest(page, { room: 'G101', ...slot });
  const detail = page.url();

  await searchRooms(page, slot);
  await expect(roomRow(page, 'F101')).toBeVisible();
  await expect(roomRow(page, 'G101')).toHaveCount(0);

  await page.goto(detail);
  await page.getByRole('button', { name: 'Hủy hồ sơ' }).click();
  await page.getByLabel('Lý do (tùy chọn)').fill('Kế hoạch thay đổi');
  await page.getByRole('button', { name: 'Xác nhận hủy' }).click();
  await expect(page.getByText('Đã hủy', { exact: true })).toBeVisible();

  await searchRooms(page, slot);
  await expect(roomRow(page, 'G101')).toBeVisible();
});
