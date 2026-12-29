// Quy tắc đặt phòng theo PA03 (GD-02, GD-27, GD-28, GD-29). MH04 dùng lại file này.
import { DATE_RULE, TIME_RULE } from '../api/messages.js';

export const MIN_ADVANCE_DAYS = 7;
export const MAX_ADVANCE_DAYS = 14;
export const SLOTS = [
  { code: 'MORNING', label: 'Buổi sáng', periods: 'Tiết 1–5', from: '07:30', to: '11:30' },
  { code: 'AFTERNOON', label: 'Buổi chiều', periods: 'Tiết 6–10', from: '13:00', to: '17:00' },
];

const DAY_MS = 24 * 60 * 60 * 1000;
const VIETNAM_OFFSET_MS = 7 * 60 * 60 * 1000;
const WEEKDAYS = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

/** Các ngày đặt được tính từ hôm nay (giờ Việt Nam): [{ iso: '2026-12-14', weekday: 'T2', short: '14/12' }, ...] */
export function bookableDays(now = new Date()) {
  const days = [];
  for (let offset = MIN_ADVANCE_DAYS; offset <= MAX_ADVANCE_DAYS; offset += 1) {
    const date = new Date(now.getTime() + VIETNAM_OFFSET_MS + offset * DAY_MS);
    const iso = date.toISOString().slice(0, 10);
    days.push({ iso, weekday: WEEKDAYS[date.getUTCDay()], short: `${iso.slice(8)}/${iso.slice(5, 7)}` });
  }
  return days;
}

const toMinutes = (time) => Number(time.slice(0, 2)) * 60 + Number(time.slice(3));
const toTime = (minutes) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/** Các mốc phút 00 và 30 của một buổi: ['07:30', '08:00', ..., '11:30'] */
export function timeOptions(slotCode) {
  const slot = SLOTS.find(({ code }) => code === slotCode);
  const times = [];
  for (let minutes = toMinutes(slot.from); minutes <= toMinutes(slot.to); minutes += 30) times.push(toTime(minutes));
  return times;
}

/** Lỗi của tiêu chí tìm phòng, theo tên ô. Rỗng nghĩa là hợp lệ. */
export function searchErrors({ date, from, to, attendeeCount }, now = new Date()) {
  const errors = {};
  if (!bookableDays(now).some(({ iso }) => iso === date)) {
    errors.date = DATE_RULE;
  }
  if (toMinutes(to) - toMinutes(from) < 60) {
    errors.to = TIME_RULE;
  }
  if (!/^[1-9]\d{0,8}$/.test(String(attendeeCount).trim())) errors.attendeeCount = 'Nhập số người là số nguyên lớn hơn 0';
  return errors;
}
