const TIME_ZONE = 'Asia/Ho_Chi_Minh';

const formatter = new Intl.DateTimeFormat('en-GB', {
  timeZone: TIME_ZONE, day: '2-digit', month: '2-digit', year: 'numeric',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
});

function partsOf(iso) {
  return Object.fromEntries(formatter.formatToParts(new Date(iso)).map(({ type, value }) => [type, value]));
}

/** '2026-12-14T01:00:00.000Z' -> '14/12/2026' */
export function formatDate(iso) {
  const { day, month, year } = partsOf(iso);
  return `${day}/${month}/${year}`;
}

/** '2026-12-14T01:00:00.000Z' -> '08:00' */
export function formatTime(iso) {
  const { hour, minute } = partsOf(iso);
  return `${hour}:${minute}`;
}

/** '2026-12-14T01:00:00.000Z' -> '14/12/2026 08:00' (giờ Việt Nam, không phụ thuộc máy người dùng). */
export function formatDateTime(iso) {
  return `${formatDate(iso)} ${formatTime(iso)}`;
}

/** Cùng ngày: '14/12/2026, 08:00–10:00'. Khác ngày: '14/12/2026 08:00 – 15/12/2026 10:00'. */
export function formatRange(startsAt, endsAt) {
  if (formatDate(startsAt) === formatDate(endsAt)) return `${formatDate(startsAt)}, ${formatTime(startsAt)}–${formatTime(endsAt)}`;
  return `${formatDateTime(startsAt)} – ${formatDateTime(endsAt)}`;
}

/** ('2026-12-14', '08:00') -> '2026-12-14T01:00:00.000Z' */
export function toIsoFromLocal(date, time) {
  return new Date(`${date}T${time}:00+07:00`).toISOString();
}

/** ISO -> giá trị của ô datetime-local, theo giờ Việt Nam: '2026-12-14T08:00' */
export function toLocalInput(iso) {
  const { day, month, year, hour, minute } = partsOf(iso);
  return `${year}-${month}-${day}T${hour}:${minute}`;
}

/** Giá trị của ô datetime-local -> ISO */
export function fromLocalInput(value) {
  return toIsoFromLocal(...value.split('T'));
}
