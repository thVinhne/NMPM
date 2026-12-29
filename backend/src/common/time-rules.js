import { dayDiff, fromLocal, localDateString } from './tz.js';

export const DAY_PARTS = Object.freeze({
  MORNING: Object.freeze({ start: '07:30', end: '11:50' }),
  AFTERNOON: Object.freeze({ start: '12:40', end: '17:00' }),
});

const HALF_HOUR_MS = 30 * 60 * 1000;
const HOUR_MS = 2 * HALF_HOUR_MS;

export function validateBookingWindow({ dayPartCode, startsAt, endsAt, now }) {
  const startTime = startsAt.getTime();
  const endTime = endsAt.getTime();
  // Giờ địa phương lệch UTC đúng 7 giờ nên dùng chung mốc phút 00/30.
  if (startTime % HALF_HOUR_MS !== 0) {
    return { ok: false, field: 'startsAt', code: 'NOT_ON_STEP' };
  }
  if (endTime % HALF_HOUR_MS !== 0) {
    return { ok: false, field: 'endsAt', code: 'NOT_ON_STEP' };
  }

  const date = localDateString(startsAt);
  const part = DAY_PARTS[dayPartCode];
  if (!Object.hasOwn(DAY_PARTS, dayPartCode) || startsAt < fromLocal(date, part.start)
    || startsAt > fromLocal(date, part.end)) {
    return { ok: false, field: 'startsAt', code: 'OUT_OF_DAY_PART' };
  }
  if (endsAt < fromLocal(date, part.start) || endsAt > fromLocal(date, part.end)) {
    return { ok: false, field: 'endsAt', code: 'OUT_OF_DAY_PART' };
  }
  if (endTime <= startTime) {
    return { ok: false, field: 'endsAt', code: 'END_BEFORE_START' };
  }
  if (endTime - startTime < HOUR_MS) {
    return { ok: false, field: 'endsAt', code: 'DURATION_TOO_SHORT' };
  }
  const daysAhead = dayDiff(localDateString(now), date);
  if (daysAhead < 7 || daysAhead > 14) {
    return { ok: false, field: 'date', code: 'DATE_OUT_OF_RANGE' };
  }
  return { ok: true };
}
