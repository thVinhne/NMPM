const TIME_ZONE = 'Asia/Ho_Chi_Minh';

const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

/** '2026-12-14T01:00:00.000Z' -> '14/12/2026 08:00' (giờ Việt Nam, không phụ thuộc máy người dùng). */
export function formatDateTime(iso) {
  const parts = Object.fromEntries(formatter.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
  return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}`;
}

/** ('2026-12-14', '08:00') -> '2026-12-14T01:00:00.000Z' */
export function toIsoFromLocal(date, time) {
  return new Date(`${date}T${time}:00+07:00`).toISOString();
}
