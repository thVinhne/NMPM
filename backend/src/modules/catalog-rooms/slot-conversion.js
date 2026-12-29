import { z } from 'zod';
import { AppError } from '../../common/errors.js';
import { addLocalDays, fromLocal } from '../../common/tz.js';

const periods = [
  ['07:30', '08:20'], ['08:20', '09:10'], ['09:10', '10:00'], ['10:10', '11:00'], ['11:00', '11:50'],
  ['12:40', '13:30'], ['13:30', '14:20'], ['14:20', '15:10'], ['15:20', '16:10'], ['16:10', '17:00'],
];
const shifts = {
  MORNING_1: ['07:30', '09:35'], MORNING_2: ['09:45', '11:50'],
  AFTERNOON_1: ['12:40', '14:45'], AFTERNOON_2: ['14:55', '17:00'],
};

const period = z.int().min(1).max(periods.length);
export const slots = z.discriminatedUnion('kind', [
  z.strictObject({ date: z.iso.date(), kind: z.literal('THEORY'), fromPeriod: period, toPeriod: period }),
  z.strictObject({ date: z.iso.date(), kind: z.literal('PRACTICE'), shift: z.enum(Object.keys(shifts)) }),
]).refine(s => s.kind === 'PRACTICE' || s.fromPeriod <= s.toPeriod);
export const weeks = z.int().min(1).max(520);

export function convertSlots(input) {
  if (!slots.safeParse(input).success) throw new AppError('VALIDATION_ERROR', 400, 'Tiết hoặc ca không hợp lệ');
  const [start, end] = input.kind === 'THEORY'
    ? [periods[input.fromPeriod - 1][0], periods[input.toPeriod - 1][1]]
    : shifts[input.shift];
  return { startsAt: fromLocal(input.date, start), endsAt: fromLocal(input.date, end) };
}

export function expandWeekly(date, count) {
  if (!z.iso.date().safeParse(date).success || !weeks.safeParse(count).success) {
    throw new AppError('VALIDATION_ERROR', 400, 'Ngày hoặc số tuần không hợp lệ');
  }
  return Array.from({ length: count }, (_, i) => addLocalDays(date, i * 7));
}
