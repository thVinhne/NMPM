import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { checkAvailability, expireStaleHolds } from '../../src/common/availability.js';
import { fromLocal } from '../../src/common/tz.js';
import { pool, query } from '../../src/config/db.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { createBlock, createCoverage, createHold, createRequest, createSchedule } from '../helpers/fixtures.js';
import { loadPa04Fixture } from '../helpers/pa04.js';

const date = '2026-12-14';
const at = (time) => fromLocal(date, time);
let fixture;

beforeAll(rebuildTestDb);
beforeEach(async () => {
  await resetDb();
  fixture = await loadPa04Fixture();
});

function check(overrides = {}) {
  return checkAvailability(pool, {
    roomId: fixture.rooms.D101.id,
    startsAt: at('10:00'),
    endsAt: at('11:30'),
    now: fixture.clock.now(),
    ...overrides,
  });
}

function hold(roomId, holdExpiresAt) {
  return createHold({
    roomId, holdExpiresAt, applicantId: fixture.accounts.NDK1.id,
    startsAt: at('08:00'), endsAt: at('10:00'),
  });
}

describe('TC-18: kiểm tra xung đột theo khoảng đóng', () => {
  it('lịch thi kết thúc đúng giờ bắt đầu vẫn gây xung đột', async () => {
    await createSchedule({ roomId: fixture.rooms.D101.id, kind: 'EXAM', startsAt: at('08:00'), endsAt: at('10:00') });
    expect(await check()).toEqual({
      result: 'CONFLICT', conflicts: [{ kind: 'EXAM', startsAt: at('08:00'), endsAt: at('10:00') }],
    });
    expect(await check({ startsAt: at('10:30') })).toEqual({ result: 'NO_CONFLICT', conflicts: [] });
  });

  it.each(['APPROVED', 'PENDING'])('lượt của hồ sơ %s gây xung đột và bỏ qua đúng ID', async (status) => {
    const { bookingId } = await createRequest({
      applicantId: fixture.accounts.NDK1.id, roomId: fixture.rooms.D101.id, status,
      startsAt: at('08:00'), endsAt: at('10:00'),
    });
    expect(await check({ ignoreBookingId: Number(bookingId) + 1 })).toEqual({
      result: 'CONFLICT', conflicts: [{ kind: 'BOOKING', startsAt: at('08:00'), endsAt: at('10:00') }],
    });
    expect(await check({ ignoreBookingId: bookingId })).toEqual({ result: 'NO_CONFLICT', conflicts: [] });
  });

  it('phân biệt chỗ giữ ở đúng hạn và vừa quá hạn', async () => {
    const now = fixture.clock.now();
    await hold(fixture.rooms.D101.id, now);
    expect((await check()).result).toBe('CONFLICT');
    expect(await check({ now: new Date(now.getTime() + 1) })).toEqual({ result: 'NO_CONFLICT', conflicts: [] });
  });

  it('bỏ qua lịch, khoảng chặn và lượt đặt không còn hiệu lực', async () => {
    const roomId = fixture.rooms.D101.id;
    const interval = { roomId, startsAt: at('09:00'), endsAt: at('11:00') };
    const schedule = await createSchedule(interval);
    const block = await createBlock(interval);
    for (const status of ['INVALIDATED', 'RELEASED', 'EXPIRED']) {
      const booking = await hold(roomId, fixture.clock.now());
      await query('UPDATE room_booking SET status = $1 WHERE id = $2', [status, booking.id]);
    }
    expect((await check()).conflicts.map(({ kind }) => kind)).toEqual(['BLOCK', 'CLASS']);
    await query('UPDATE class_exam_schedule SET active = false WHERE id = $1', [schedule.id]);
    await query('UPDATE room_block SET active = false WHERE id = $1', [block.id]);
    expect(await check()).toEqual({ result: 'NO_CONFLICT', conflicts: [] });
  });
});

describe('TC-19: dữ liệu lịch chưa được xác nhận đầy đủ', () => {
  it.each([{ classComplete: false }, { examComplete: false }, null])(
    'trả UNDETERMINED khi coverage là %j',
    async (coverage) => {
      const roomId = fixture.rooms.D101.id;
      if (coverage) await createCoverage(roomId, date, coverage);
      else await query('DELETE FROM schedule_coverage WHERE room_id = $1 AND date = $2', [roomId, date]);
      await createBlock({ roomId, startsAt: at('09:00'), endsAt: at('11:00') });
      expect(await check()).toEqual({ result: 'UNDETERMINED', conflicts: [] });
    },
  );

  it('trả UNDETERMINED khi không đọc được lịch', async () => {
    const client = { query: vi.fn().mockRejectedValue(new Error('Read failed')) };
    expect(await checkAvailability(client, {
      roomId: fixture.rooms.D101.id, startsAt: at('10:00'), endsAt: at('11:30'), now: fixture.clock.now(),
    })).toEqual({ result: 'UNDETERMINED', conflicts: [] });
  });
});

describe('expireStaleHolds', () => {
  it('chỉ thu hồi chỗ giữ quá hạn trong các phòng chỉ định', async () => {
    const now = fixture.clock.now();
    const previous = new Date(now.getTime() - 1);
    const { rooms, accounts } = fixture;
    const stale = await hold(rooms.D101.id, previous);
    const current = await hold(rooms.E101.id, now);
    const other = await hold(rooms.F101.id, previous);
    const request = await createRequest({
      applicantId: accounts.NDK1.id, roomId: rooms.D101.id, startsAt: at('10:30'), endsAt: at('11:30'),
    });
    expect(await expireStaleHolds(pool, [rooms.D101.id, rooms.E101.id], now)).toBe(1);
    expect(await expireStaleHolds(pool, [rooms.D101.id, rooms.E101.id], now)).toBe(0);
    const { rows } = await query('SELECT id, status, ended_at FROM room_booking ORDER BY id');
    expect(rows).toEqual([
      { id: stale.id, status: 'EXPIRED', ended_at: now },
      { id: current.id, status: 'TEMP_HOLD', ended_at: null },
      { id: other.id, status: 'TEMP_HOLD', ended_at: null },
      { id: request.bookingId, status: 'REQUEST_HOLD', ended_at: null },
    ]);
  });
});
