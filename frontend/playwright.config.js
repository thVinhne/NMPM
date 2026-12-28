import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';

const root = fileURLToPath(new URL('..', import.meta.url));
try {
  process.loadEnvFile(`${root}.env`);
} catch { /* chưa có .env: báo lỗi rõ ở dưới */ }
const databaseUrl = process.env.DATABASE_URL_E2E;
if (!databaseUrl) throw new Error('Thiếu DATABASE_URL_E2E trong file .env ở thư mục gốc');

// Cổng riêng để không đụng bản đang chạy bằng npm run dev và không ghi nhầm vào CSDL phát triển.
const API_PORT = '3100';
const WEB_PORT = '5174';
const backend = { cwd: root, env: { DATABASE_URL: databaseUrl, PORT: API_PORT } };

export default defineConfig({
  testDir: './e2e',
  // Các luồng dùng chung một CSDL nên chạy lần lượt.
  workers: 1,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  use: {
    baseURL: `http://localhost:${WEB_PORT}`,
    locale: 'vi-VN',
    timezoneId: 'Asia/Ho_Chi_Minh',
    // Windows có sẵn Edge nên không phải tải thêm trình duyệt.
    channel: process.env.E2E_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : undefined),
    screenshot: 'only-on-failure',
  },
  webServer: [
    // Nạp lại dữ liệu PA04 trước mỗi lần chạy. Script tự từ chối CSDL không có tên kết thúc bằng _test.
    { ...backend, command: 'node scripts/e2e-seed.js && node backend/src/server.js', url: `http://localhost:${API_PORT}/api/auth/me` },
    { ...backend, command: 'node backend/src/worker/worker.js' },
    // Vite chỉ cho một bản chạy mỗi thư mục. Bỏ khóa để chạy được cả khi npm run dev đang mở.
    { command: 'npx vite --bypass-lock', env: { API_PORT, WEB_PORT }, url: `http://localhost:${WEB_PORT}` },
  ],
});
