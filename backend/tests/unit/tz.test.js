import { describe, expect, it } from 'vitest';
import { addLocalDays, dayDiff, fromLocal, localDateString } from '../../src/common/tz.js';

describe('tz (độ lệch cố định +07:00)', () => {
  it('localDateString đổi sang ngày địa phương', () => {
    expect(localDateString(new Date('2026-12-06T18:00:00Z'))).toBe('2026-12-07');
    expect(localDateString(new Date('2026-12-06T16:59:59Z'))).toBe('2026-12-06');
  });

  it('fromLocal ghép ngày và giờ địa phương thành thời điểm UTC', () => {
    expect(fromLocal('2026-12-14', '08:00').toISOString()).toBe('2026-12-14T01:00:00.000Z');
    expect(fromLocal('2026-12-14', '00:30').toISOString()).toBe('2026-12-13T17:30:00.000Z');
  });

  it('dayDiff đếm số ngày lịch giữa hai ngày', () => {
    expect(dayDiff('2026-12-07', '2026-12-14')).toBe(7);
    expect(dayDiff('2026-12-14', '2026-12-07')).toBe(-7);
    expect(dayDiff('2026-12-31', '2027-01-01')).toBe(1);
  });

  it('addLocalDays cộng ngày qua ranh giới tháng và năm', () => {
    expect(addLocalDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addLocalDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});
