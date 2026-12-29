import { roomRef } from '../requests/request.repository.js';

export async function readImpactEvent(client, eventId) {
  const { rows } = await client.query(
    'SELECT room_id AS "roomId", incident_id AS "incidentId" FROM impact_event WHERE id = $1 FOR UPDATE', [eventId],
  );
  return rows[0];
}

export async function insertIncident(client, { roomId, staffId, description, startsAt, endsAt }, now) {
  const { rows } = await client.query(
    'INSERT INTO incident (room_id, reporter_id, description, recorded_at) VALUES ($1, $2, $3, $4) RETURNING id',
    [roomId, staffId, description, now],
  );
  const { id } = rows[0];
  await client.query(
    `INSERT INTO room_block (room_id, incident_id, block_type, reason, starts_at, ends_at)
     VALUES ($1, $2, 'INCIDENT', 'Sự cố phòng', $3, $4)`, [roomId, id, startsAt, endsAt],
  );
  return id;
}

export function connectIncident(client, eventId, incidentId) {
  return client.query('UPDATE impact_event SET incident_id = $2 WHERE id = $1', [eventId, incidentId]);
}

const blockRange = `SELECT min(b.starts_at) AS "startsAt", max(b.ends_at) AS "endsAt"
  FROM room_block b WHERE b.incident_id = i.id`;

export async function listIncidents(client, roomIds, eventId) {
  const { rows } = await client.query(
    `SELECT i.id, e.id AS "eventId", ${roomRef('room')} AS room, periods.*,
       i.description, i.status, i.recorded_at AS "recordedAt", i.resolved_at AS "resolvedAt", i.version
     FROM incident i JOIN room ON room.id = i.room_id
     JOIN impact_event e ON e.incident_id = i.id
     CROSS JOIN LATERAL (${blockRange}) periods
     WHERE i.room_id = ANY($1::bigint[]) AND ($2::bigint IS NULL OR e.id = $2)
     ORDER BY i.recorded_at DESC, i.id DESC, e.id`, [roomIds, eventId ?? null],
  );
  return rows;
}

export async function listImpacts(client, roomIds, eventId) {
  const { rows } = await client.query(
    `SELECT e.id AS "eventId", r.id AS "requestId", r.code AS "requestCode", r.status AS "requestStatus",
       ${roomRef('room')} AS room, r.starts_at AS "startsAt", r.ends_at AS "endsAt", e.summary, i.status
     FROM request_impact i JOIN impact_event e ON e.id = i.event_id JOIN booking_request r ON r.id = i.request_id
     JOIN room ON room.id = e.room_id
     WHERE i.status = 'MONITORING' AND e.room_id = ANY($1::bigint[]) AND r.current_room_id = ANY($1::bigint[])
       AND ($2::bigint IS NULL OR e.id = $2)
     ORDER BY r.starts_at, r.id, e.id`, [roomIds, eventId ?? null],
  );
  return rows;
}

export async function locateIncident(client, incidentId) {
  const { rows } = await client.query('SELECT room_id AS "roomId" FROM incident WHERE id = $1', [incidentId]);
  return rows[0];
}

export async function readIncidentForRestore(client, incidentId) {
  const { rows } = await client.query(
    `SELECT i.id, i.room_id AS "roomId", i.status, i.version, periods.* FROM incident i
     CROSS JOIN LATERAL (${blockRange}) periods WHERE i.id = $1 FOR UPDATE OF i`, [incidentId],
  );
  return rows[0];
}

export async function releaseIncidentRange(client, { incidentId, restoreFrom, restoreTo }) {
  // Hai đầu thuộc khoảng đóng. Giữ phần còn lại cách mỗi đầu phần khôi phục một micro giây.
  await client.query(
    `WITH prior AS (
       UPDATE room_block SET active = false, version = version + 1
       WHERE incident_id = $1 AND active
         AND tstzrange(starts_at, ends_at, '[]') && tstzrange($2::timestamptz, $3::timestamptz, '[]')
       RETURNING *
     ), remaining AS (
       SELECT room_id, incident_id, block_type, reason, starts_at, $2::timestamptz - interval '1 microsecond' AS ends_at
       FROM prior WHERE starts_at < $2
       UNION ALL
       SELECT room_id, incident_id, block_type, reason, $3::timestamptz + interval '1 microsecond', ends_at
       FROM prior WHERE ends_at > $3
     )
     INSERT INTO room_block (room_id, incident_id, block_type, reason, starts_at, ends_at)
     SELECT room_id, incident_id, block_type, reason, starts_at, ends_at FROM remaining
     -- Bỏ mẩu dưới 1 ms: API chỉ trả đến mili giây nên không gỡ được, sự cố sẽ không bao giờ đóng.
     WHERE ends_at - starts_at >= interval '1 millisecond'`,
    [incidentId, restoreFrom, restoreTo],
  );
}

export async function finishIncident(client, incidentId, now) {
  const { rows } = await client.query(
    // Còn khoảng chặn thì sự cố vẫn mở, để cán bộ khôi phục tiếp được.
    `UPDATE incident SET (status, resolved_at) = (
       SELECT CASE WHEN count(*) > 0 THEN 'UNRESOLVED' ELSE 'RESOLVED' END,
         CASE WHEN count(*) = 0 THEN $2::timestamptz END
       FROM room_block WHERE incident_id = $1 AND active
     ), version = version + 1
     WHERE id = $1 RETURNING id, status, version`, [incidentId, now],
  );
  return rows[0];
}

export async function findRestoreCandidates(client, { incidentId, restoreFrom, restoreTo }) {
  const { rows } = await client.query(
    `SELECT r.id AS "requestId", r.applicant_id AS "applicantId", r.code,
       r.activity_name AS "activityName", r.attendee_count AS "attendeeCount", r.current_room_id AS "roomId",
       r.starts_at AS "startsAt", r.ends_at AS "endsAt", b.id AS "bookingId"
     FROM booking_request r
     JOIN room_booking b ON b.request_id = r.id AND b.status IN ('REQUEST_HOLD', 'APPROVED')
     WHERE r.status IN ('PENDING', 'APPROVED')
       AND tstzrange(r.starts_at, r.ends_at, '[]') && tstzrange($2::timestamptz, $3::timestamptz, '[]')
       AND EXISTS (
         SELECT 1 FROM request_impact i JOIN impact_event e ON e.id = i.event_id
         WHERE i.request_id = r.id AND e.incident_id = $1 AND e.room_id = r.current_room_id
       )
       AND EXISTS (
         SELECT 1 FROM request_impact i JOIN impact_event e ON e.id = i.event_id
         WHERE i.request_id = r.id AND i.status = 'MONITORING'
           AND e.incident_id IS NOT NULL AND e.room_id = r.current_room_id
       )
     ORDER BY r.id FOR UPDATE OF r`, [incidentId, restoreFrom, restoreTo],
  );
  return rows;
}

export async function hasOpenImpact(client, requestId) {
  const { rowCount } = await client.query(
    "SELECT 1 FROM request_impact WHERE request_id = $1 AND status = 'MONITORING' LIMIT 1", [requestId],
  );
  return rowCount > 0;
}
