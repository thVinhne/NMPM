// Múi giờ Asia/Ho_Chi_Minh dùng độ lệch cố định +07:00 (không có giờ mùa hè).
const OFFSET_MS = 7 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

function dateStringToUtcMs(dateStr) {
  return Date.parse(`${dateStr}T00:00:00Z`);
}

/** Ngày địa phương (YYYY-MM-DD) của một thời điểm. */
export function localDateString(d) {
  return new Date(d.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** Thời điểm tương ứng với ngày (YYYY-MM-DD) và giờ (HH:mm) theo giờ địa phương. */
export function fromLocal(dateStr, hhmm) {
  return new Date(`${dateStr}T${hhmm}:00+07:00`);
}

export function addLocalDays(dateStr, n) {
  return new Date(dateStringToUtcMs(dateStr) + n * DAY_MS).toISOString().slice(0, 10);
}

/** Số ngày lịch từ a đến b (dương khi b sau a). */
export function dayDiff(a, b) {
  return Math.round((dateStringToUtcMs(b) - dateStringToUtcMs(a)) / DAY_MS);
}
