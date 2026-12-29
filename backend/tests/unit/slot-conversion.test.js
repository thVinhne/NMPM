import { expect, it } from 'vitest';
import { convertSlots, expandWeekly } from '../../src/modules/catalog-rooms/slot-conversion.js';
import { fromLocal } from '../../src/common/tz.js';

const date = '2026-12-14';
it.each([
  [6, 6, '12:40', '13:30'], [1, 5, '07:30', '11:50'], [3, 4, '09:10', '11:00'],
])('converts periods %i–%i', (fromPeriod, toPeriod, start, end) => {
  expect(convertSlots({ date, kind: 'THEORY', fromPeriod, toPeriod })).toEqual({
    startsAt: fromLocal(date, start), endsAt: fromLocal(date, end),
  });
});

it.each([
  ['MORNING_1', '07:30', '09:35'], ['MORNING_2', '09:45', '11:50'],
  ['AFTERNOON_1', '12:40', '14:45'], ['AFTERNOON_2', '14:55', '17:00'],
])('converts %s', (shift, start, end) => {
  expect(convertSlots({ date, kind: 'PRACTICE', shift })).toEqual({
    startsAt: fromLocal(date, start), endsAt: fromLocal(date, end),
  });
});

it('rejects invalid ranges and expands weeks', () => {
  for (const [fromPeriod, toPeriod] of [[4, 3], [1, 11]]) {
    expect(() => convertSlots({ date, kind: 'THEORY', fromPeriod, toPeriod }))
      .toThrow(expect.objectContaining({ code: 'VALIDATION_ERROR' }));
  }
  expect(expandWeekly(date, 3)).toEqual([date, '2026-12-21', '2026-12-28']);
});
