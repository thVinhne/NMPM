export async function findAffectedBookings(client, { roomId, startsAt, endsAt, unsuitableFor, now }) {
  const { rows } = await client.query(
    `SELECT b.id AS "bookingId", b.status AS "bookingStatus", r.id AS "requestId", r.status,
       r.code, r.activity_name AS "activityName", r.starts_at AS "startsAt", r.ends_at AS "endsAt",
       a.email, p.code AS "roomCode", p.name AS "roomName"
     FROM room_booking b JOIN room p ON p.id = b.room_id
     LEFT JOIN booking_request r ON r.id = b.request_id LEFT JOIN account a ON a.id = r.applicant_id
     WHERE b.room_id = $1 AND tstzrange(b.starts_at, b.ends_at, '[]') && tstzrange($2::timestamptz, $3::timestamptz, '[]')
       AND ((b.status = 'TEMP_HOLD' AND b.hold_expires_at >= $4)
         OR (b.status IN ('REQUEST_HOLD', 'APPROVED') AND r.status IN ('PENDING', 'APPROVED')))
       AND ($7::boolean OR b.attendee_count > $5 OR EXISTS (
         SELECT 1 FROM jsonb_to_recordset($6::jsonb) AS reduced("equipmentId" bigint, quantity int)
         WHERE EXISTS (SELECT 1 FROM hold_equipment h WHERE b.status = 'TEMP_HOLD'
           AND h.booking_id = b.id AND h.equipment_id = reduced."equipmentId" AND h.quantity > reduced.quantity)
           OR EXISTS (SELECT 1 FROM request_equipment e WHERE e.request_id = r.id
             AND e.equipment_id = reduced."equipmentId" AND e.quantity > reduced.quantity)
       )) ORDER BY b.id`, [
      roomId, startsAt, endsAt ?? null, now, unsuitableFor?.capacity ?? null,
      JSON.stringify(unsuitableFor?.equipment ?? []), unsuitableFor == null,
    ],
  );
  return rows;
}

export async function findRecordedImpact(client, event) {
  const { rows } = await client.query(
    `SELECT id FROM impact_event
     WHERE audit_log_id = $1 AND room_id = $2 AND event_type = $3 AND impact_starts_at = $4
       AND impact_ends_at IS NOT DISTINCT FROM $5
     ORDER BY id LIMIT 1`, [event.auditLogId, event.roomId, event.eventType, event.impactStartsAt, event.impactEndsAt ?? null],
  );
  return rows[0];
}

export async function insertImpact(client, event) {
  const { rows } = await client.query(
    `INSERT INTO impact_event (room_id, incident_id, audit_log_id, event_type, impact_starts_at, impact_ends_at, summary, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`, [event.roomId, event.incidentId ?? null, event.auditLogId,
      event.eventType, event.impactStartsAt, event.impactEndsAt ?? null, event.summary, event.now],
  );
  return rows[0].id;
}

export async function findRecordedRequests(client, eventId) {
  const { rows } = await client.query(
    `SELECT r.id AS "requestId", r.status FROM request_impact i JOIN booking_request r ON r.id = i.request_id
     WHERE i.event_id = $1 ORDER BY r.id`, [eventId],
  );
  return rows;
}

export async function invalidateHolds(client, ids, now) {
  const { rowCount } = await client.query(
    `UPDATE room_booking SET status = 'INVALIDATED', ended_at = $2
     WHERE id = ANY($1::bigint[]) AND status = 'TEMP_HOLD' AND hold_expires_at >= $2`, [ids, now],
  );
  return rowCount;
}

export async function addRequestImpacts(client, eventId, ids, now) {
  const { rows } = await client.query(
    `INSERT INTO request_impact (event_id, request_id, status, recorded_at)
     SELECT $1, id, 'MONITORING', $3 FROM unnest($2::bigint[]) AS id
     ON CONFLICT (event_id, request_id) DO NOTHING RETURNING request_id`, [eventId, ids, now],
  );
  return rows.map(({ request_id }) => request_id);
}

export async function readAuditCorrelation(client, auditLogId) {
  const { rows } = await client.query('SELECT correlation_id FROM audit_log WHERE id = $1', [auditLogId]);
  return rows[0].correlation_id;
}
