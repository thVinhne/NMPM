import { localDateString } from './tz.js';

// Các truy vấn dùng cùng điều kiện chồng lấn và cùng mốc hiệu lực chỗ giữ.
export const availabilitySlot = `SELECT tstzrange($1::timestamptz, $2::timestamptz, '[]') AS period,
  $3::timestamptz AS checked_at, $4::bigint AS ignored_booking_id, $5::date AS local_date`;

export const roomConflicts = `
  SELECT s.kind, s.starts_at, s.ends_at
  FROM class_exam_schedule s
  WHERE s.room_id = r.id AND s.active
    AND tstzrange(s.starts_at, s.ends_at, '[]') && slot.period

  UNION ALL

  SELECT 'BLOCK', b.starts_at, b.ends_at
  FROM room_block b
  WHERE b.room_id = r.id AND b.active
    AND tstzrange(b.starts_at, b.ends_at, '[]') && slot.period

  UNION ALL

  SELECT 'BOOKING', b.starts_at, b.ends_at
  FROM room_booking b
  WHERE b.room_id = r.id AND b.id IS DISTINCT FROM slot.ignored_booking_id
    AND b.status IN ('REQUEST_HOLD', 'APPROVED', 'TEMP_HOLD')
    AND (b.status <> 'TEMP_HOLD' OR b.hold_expires_at >= slot.checked_at)
    AND tstzrange(b.starts_at, b.ends_at, '[]') && slot.period`;

export function availabilityParams({ startsAt, endsAt, now, ignoreBookingId }) {
  return [startsAt, endsAt, now, ignoreBookingId ?? null, localDateString(startsAt)];
}

export async function findRoomAvailability(client, { roomId, ...window }) {
  const { rows } = await client.query(
    `WITH slot AS (${availabilitySlot})
     SELECT (coverage.class_complete AND coverage.exam_complete) AS "hasCoverage",
       conflict.kind, conflict.starts_at AS "startsAt", conflict.ends_at AS "endsAt"
     FROM room r
     CROSS JOIN slot
     LEFT JOIN schedule_coverage coverage ON coverage.room_id = r.id AND coverage.date = slot.local_date
     LEFT JOIN LATERAL (${roomConflicts}) conflict ON coverage.class_complete AND coverage.exam_complete
     WHERE r.id = $6 AND r.status = 'ACTIVE'
     ORDER BY conflict.starts_at, conflict.ends_at, conflict.kind`,
    [...availabilityParams(window), roomId],
  );
  return rows;
}

export async function expireRoomHolds(client, roomIds, now) {
  const { rowCount } = await client.query(
    `UPDATE room_booking
     SET status = 'EXPIRED', ended_at = $2
     WHERE room_id = ANY($1::bigint[]) AND status = 'TEMP_HOLD' AND hold_expires_at < $2`,
    [roomIds, now],
  );
  return rowCount;
}

// Toàn bộ phòng, cho worker. Cùng điều kiện quá hạn với expireRoomHolds: đúng tại hạn vẫn còn hiệu lực.
export async function expireAllHolds(client, now) {
  const { rowCount } = await client.query(
    `UPDATE room_booking
     SET status = 'EXPIRED', ended_at = $1
     WHERE status = 'TEMP_HOLD' AND hold_expires_at < $1`,
    [now],
  );
  return rowCount;
}
