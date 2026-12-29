import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import * as db from '../../src/config/db.js';
import { expireHolds, name, run } from '../../src/worker/tasks/hold-expiry.js';
import { runWorker } from '../../src/worker/worker.js';
import { makeClock } from '../helpers/clock.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { createHold, createRequest } from '../helpers/fixtures.js';
import { loadPa04Fixture } from '../helpers/pa04.js';

const at = (time) => new Date(`2026-12-14T${time}:00+07:00`);
let fixture;
let now;

beforeAll(rebuildTestDb);
beforeEach(async () => {
  await resetDb();
  fixture = await loadPa04Fixture();
  now = fixture.clock.now();
});
afterAll(() => db.pool.end());

const slot = (code) => ({ roomId: fixture.rooms[code].id, applicantId: fixture.accounts.NDK1.id,
  startsAt: at('08:00'), endsAt: at('10:00') });
const hold = (code, expiresInMs) => createHold({ ...slot(code), holdExpiresAt: new Date(now.getTime() + expiresInMs) });
const bookings = async () => (await db.query('SELECT status, ended_at FROM room_booking ORDER BY id')).rows;

it('thu hồi chỗ giữ quá hạn, ghi mốc kết thúc và trả số dòng', async () => {
  await hold('D101', -1);
  await hold('E101', -60_000);
  expect(await expireHolds(db.pool, now)).toBe(2);
  expect(await bookings()).toEqual([{ status: 'EXPIRED', ended_at: now }, { status: 'EXPIRED', ended_at: now }]);
  expect(await expireHolds(db.pool, now)).toBe(0);
});

it('chỗ giữ đúng tại hạn vẫn còn hiệu lực', async () => {
  await hold('D101', 0);
  expect(await expireHolds(db.pool, now)).toBe(0);
  expect(await bookings()).toEqual([{ status: 'TEMP_HOLD', ended_at: null }]);
});

it('không đụng lượt của hồ sơ chờ xử lý hay đã duyệt', async () => {
  await createRequest({ ...slot('D101'), status: 'PENDING' });
  await createRequest({ ...slot('E101'), status: 'APPROVED' });
  expect(await expireHolds(db.pool, new Date(at('12:00').getTime()))).toBe(0);
  expect((await bookings()).map(({ status }) => status)).toEqual(['REQUEST_HOLD', 'APPROVED']);
});

it('sau khi thu hồi, phòng và khung giờ đó giữ lại được', async () => {
  await hold('D101', -1);
  await expect(hold('D101', 60_000)).rejects.toThrow(/exclusion/);
  await expireHolds(db.pool, now);
  await expect(hold('D101', 60_000)).resolves.toHaveProperty('id');
});

it('worker nạp tác vụ và xử lý hết lượt quá hạn trong một tick, chu kỳ dưới một phút', async () => {
  await hold('D101', -1);
  await hold('E101', -1);
  const logger = { error: vi.fn() };
  const ctx = { db, clock: makeClock(now.toISOString()), logger,
    services: { notifications: { processDueEmails: async () => ({ processed: 0 }) } } };
  const timer = vi.spyOn(globalThis, 'setInterval');
  const worker = runWorker({ ctx });
  try {
    expect(timer.mock.calls[0][1]).toBeLessThan(60_000);
    await worker.tick();
  } finally {
    worker.stop();
    timer.mockRestore();
  }
  expect(logger.error).not.toHaveBeenCalled();
  expect((await bookings()).map(({ status }) => status)).toEqual(['EXPIRED', 'EXPIRED']);
});

it('tác vụ dùng đồng hồ của máy chủ', async () => {
  await hold('D101', 1000);
  const clock = makeClock(now.toISOString());
  expect(name).toBe('hold-expiry');
  await run({ db, clock });
  expect((await bookings())[0].status).toBe('TEMP_HOLD');
  clock.advance(1001);
  await run({ db, clock });
  expect((await bookings())[0].status).toBe('EXPIRED');
});
