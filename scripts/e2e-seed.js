// Nạp dữ liệu PA04 vào CSDL e2e riêng (`npm run e2e:seed`).
// Không dùng CSDL phát triển: mã phòng là duy nhất và F101 thật có 50 chỗ, khác fixture PA04 (80 chỗ).
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';

dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

const e2eUrl = process.env.DATABASE_URL_E2E;
if (!e2eUrl) {
  console.error('Thiếu DATABASE_URL_E2E trong .env');
  process.exit(1);
}
// config/db.js đọc DATABASE_URL lúc import, nên phải đặt trước khi import động bên dưới.
process.env.DATABASE_URL = e2eUrl;
process.env.NODE_ENV = 'test';

const { pool } = await import('../backend/src/config/db.js');
const { migrate } = await import('../backend/db/migrate.js');
const { assertTestDatabase, resetDb } = await import('../backend/tests/helpers/db.js');
const { loadPa04Fixture } = await import('../backend/tests/helpers/pa04.js');

// Ngày đặt cách hôm nay 7–14 ngày: tính cả hôm nay thì cần 15 ngày để phủ tới ngày +14.
const COVERAGE_DAYS = 15;

try {
  assertTestDatabase(); // trước cả migrate: không đụng vào CSDL phát triển
  const applied = await migrate();
  if (applied.length) console.log(`Đã áp dụng migration: ${applied.join(', ')}`);
  await resetDb();
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(new Date());
  const fixture = await loadPa04Fixture({
    now: new Date(),
    coverageFrom: today,
    coverageDays: COVERAGE_DAYS,
  });
  console.log(
    `E2E seed xong: ${Object.keys(fixture.accounts).length} tài khoản, ` +
      `${Object.keys(fixture.rooms).length} phòng, coverage ${COVERAGE_DAYS} ngày từ ${today}.`,
  );
} catch (err) {
  console.error('E2E seed thất bại:', err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
