import { expect, it } from 'vitest';
import { bookableDays } from './bookingRules.js';

it('TC-07: đặt ngày 07/12/2026 thì dùng được từ 14/12 đến 21/12', () => {
  const days = bookableDays(new Date('2026-12-07T08:00:00+07:00'));
  expect(days).toHaveLength(8);
  expect(days[0]).toEqual({ iso: '2026-12-14', weekday: 'T2', short: '14/12' });
  expect(days.at(-1).iso).toBe('2026-12-21');
});

it('tính ngày theo giờ Việt Nam, kể cả lúc rạng sáng', () => {
  expect(bookableDays(new Date('2026-12-06T17:30:00Z'))[0].iso).toBe('2026-12-14');
});
