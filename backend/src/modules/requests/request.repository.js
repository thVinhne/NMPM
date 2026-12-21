export async function lockOperation(client, operationId) {
  await client.query('SELECT pg_advisory_xact_lock(9, hashtext($1::text))', [operationId]);
}

export async function findOperation(client, operationId) {
  const { rows } = await client.query(
    `SELECT id, code, applicant_id AS "applicantId", request_fingerprint AS fingerprint
     FROM booking_request WHERE operation_id = $1`, [operationId],
  );
  return rows[0];
}

export async function nextRequestNumber(client, month) {
  const { rows } = await client.query(
    `INSERT INTO request_counter (month, last_number) VALUES ($1, 1)
     ON CONFLICT (month) DO UPDATE SET last_number = request_counter.last_number + 1 RETURNING last_number`, [month],
  );
  return rows[0].last_number;
}

export async function insertRequest(client, input, hold, code, fingerprint, now) {
  const { rows } = await client.query(
    `INSERT INTO booking_request (code, operation_id, request_fingerprint, applicant_id, initial_room_id, current_room_id,
       unit_name, activity_name, purpose, attendee_count, day_part_code, starts_at, ends_at, status, submitted_at)
     VALUES ($1, $2, $3, $4, $5, $5, $6, $7, $8, $9, $10, $11, $12, 'PENDING', $13) RETURNING id, code`,
    [code, input.operationId, fingerprint, input.applicantId, hold.roomId, input.unitName,
      input.activityName, input.purpose, hold.attendeeCount, hold.dayPartCode, hold.startsAt, hold.endsAt, now],
  );
  return rows[0];
}

export async function submitHold(client, holdId, requestId) {
  await client.query("UPDATE room_booking SET request_id = $2, status = 'REQUEST_HOLD' WHERE id = $1", [holdId, requestId]);
  await client.query(
    `INSERT INTO request_equipment (request_id, equipment_id, quantity)
     SELECT $2, equipment_id, quantity FROM hold_equipment WHERE booking_id = $1`, [holdId, requestId],
  );
}

export async function findEmail(client, accountId) {
  const { rows } = await client.query('SELECT email FROM account WHERE id = $1', [accountId]);
  return rows[0].email;
}

export function roomRef(alias) {
  return `jsonb_build_object('id', ${alias}.id, 'code', ${alias}.code, 'name', ${alias}.name,
    'buildingId', ${alias}.building_id, 'floor', ${alias}.floor)`;
}

export function useHistorySnapshot(client) {
  return client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');
}

export const summaryFields = `r.id, r.code, r.status, r.unit_name AS "unitName", r.activity_name AS "activityName",
  r.starts_at AS "startsAt", r.ends_at AS "endsAt", r.submitted_at AS "submittedAt", r.version,
  ${roomRef('current_room')} AS "currentRoom",
  EXISTS (SELECT 1 FROM request_impact i WHERE i.request_id = r.id AND i.status = 'MONITORING') AS "needsManualHandling"`;

export async function listRequests(client, applicantId, { code, status, from, until }) {
  const { rows } = await client.query(
    `SELECT ${summaryFields} FROM booking_request r JOIN room current_room ON current_room.id = r.current_room_id
     WHERE r.applicant_id = $1 AND ($2::text IS NULL OR strpos(upper(r.code), upper($2)) > 0)
       AND ($3::text IS NULL OR r.status = $3)
       AND ($4::timestamptz IS NULL OR r.starts_at >= $4)
       AND ($5::timestamptz IS NULL OR r.starts_at < $5)
     ORDER BY r.submitted_at DESC, r.id DESC`, [applicantId, code ?? null, status ?? null, from ?? null, until ?? null],
  );
  return rows;
}

export async function readRequestDetail(client, requestId) {
  const { rows } = await client.query(
    `SELECT ${summaryFields}, r.applicant_id AS "applicantId", ${roomRef('initial_room')} AS "initialRoom",
       r.purpose, r.attendee_count AS "attendeeCount", r.day_part_code AS "dayPartCode",
       r.reject_reason_type AS "rejectReasonType", r.reject_reason AS "rejectReason",
       COALESCE((SELECT jsonb_agg(jsonb_build_object('equipmentId', equipment_id, 'quantity', quantity) ORDER BY equipment_id)
                 FROM request_equipment WHERE request_id = r.id), '[]'::jsonb) AS equipment
     FROM booking_request r JOIN room current_room ON current_room.id = r.current_room_id
     JOIN room initial_room ON initial_room.id = r.initial_room_id WHERE r.id = $1`, [requestId],
  );
  return rows[0];
}

export async function readTimeline(client, requestId) {
  const { rows } = await client.query(
    `SELECT a.action, a.occurred_at AS "occurredAt", a.reason,
       CASE WHEN old_room.id IS NOT NULL THEN ${roomRef('old_room')} END AS "oldRoom",
       CASE WHEN new_room.id IS NOT NULL THEN ${roomRef('new_room')} END AS "newRoom"
     FROM audit_log a
     LEFT JOIN room old_room ON a.action = 'ROOM_CHANGE' AND old_room.id::text =
       coalesce(a.data_before->>'roomId', a.data_before->>'currentRoomId', a.data_before->>'id')
     LEFT JOIN room new_room ON a.action = 'ROOM_CHANGE' AND new_room.id::text =
       coalesce(a.data_after->>'roomId', a.data_after->>'currentRoomId', a.data_after->>'id')
     WHERE a.request_id = $1 AND a.action IN ('SUBMIT', 'APPROVE', 'REJECT', 'ROOM_CHANGE', 'CANCEL')
     ORDER BY a.occurred_at, a.id`, [requestId],
  );
  return rows;
}

export async function readImpacts(client, requestId) {
  const { rows } = await client.query(
    `SELECT i.event_id AS "eventId", ${roomRef('room')} AS room, i.status, e.summary,
       i.recorded_at AS "recordedAt", i.resolved_at AS "resolvedAt", i.resolution
     FROM request_impact i JOIN impact_event e ON e.id = i.event_id JOIN room ON room.id = e.room_id
     WHERE i.request_id = $1 ORDER BY i.recorded_at, i.event_id`, [requestId],
  );
  return rows;
}

export async function locateRequest(client, requestId) {
  const { rows } = await client.query(
    'SELECT applicant_id AS "applicantId", current_room_id AS "roomId" FROM booking_request WHERE id = $1',
    [requestId],
  );
  return rows[0];
}

export async function readLockedRequest(client, requestId) {
  const { rows } = await client.query(
    `SELECT r.id, r.code, r.status, r.version, r.activity_name AS "activityName", r.applicant_id AS "applicantId",
       r.current_room_id AS "roomId", r.starts_at AS "startsAt", r.ends_at AS "endsAt", r.attendee_count AS "attendeeCount",
       room.code AS "roomCode", room.name AS "roomName"
     FROM booking_request r JOIN room ON room.id = r.current_room_id WHERE r.id = $1 FOR UPDATE OF r`, [requestId],
  );
  return rows[0];
}

export async function readActiveBooking(client, requestId) {
  const { rows } = await client.query(
    `SELECT id FROM room_booking WHERE request_id = $1 AND status IN ('REQUEST_HOLD', 'APPROVED')`, [requestId],
  );
  return rows[0];
}

export async function readRequestEquipment(client, requestId) {
  const { rows } = await client.query(
    `SELECT equipment_id AS "equipmentId", quantity FROM request_equipment WHERE request_id = $1 ORDER BY equipment_id`, [requestId],
  );
  return rows;
}

export async function assignRequestRoom(client, { requestId, bookingId, roomId }) {
  await client.query(
    "UPDATE room_booking SET room_id = $2, status = 'APPROVED' WHERE id = $1", [bookingId, roomId],
  );
  const { rows } = await client.query(
    `UPDATE booking_request SET current_room_id = $2, status = 'APPROVED', version = version + 1
     WHERE id = $1 RETURNING id, status, current_room_id AS "currentRoomId", version`, [requestId, roomId],
  );
  return rows[0];
}

export async function resolveRequestImpacts(client, { requestId, actorId, now, resolution, incidentRoomId }) {
  const { rowCount } = await client.query(
    `UPDATE request_impact i SET status = 'RESOLVED', resolved_at = $2, resolved_by = $3, resolution = $4
     WHERE i.request_id = $1 AND i.status = 'MONITORING'
       AND ($5::bigint IS NULL OR EXISTS (
         SELECT 1 FROM impact_event e WHERE e.id = i.event_id AND e.incident_id IS NOT NULL AND e.room_id = $5
       ))`,
    [requestId, now, actorId, resolution, incidentRoomId ?? null],
  );
  return rowCount;
}

export async function bumpRequestVersions(client, ids) {
  await client.query('UPDATE booking_request SET version = version + 1 WHERE id = ANY($1::bigint[])', [ids]);
}

export async function cancelBooking(client, requestId, applicantId, now) {
  const { rows } = await client.query(
    "UPDATE booking_request SET status = 'CANCELLED', version = version + 1 WHERE id = $1 RETURNING id, status, version", [requestId],
  );
  await client.query(
    `UPDATE room_booking SET status = 'RELEASED', ended_at = $2
     WHERE request_id = $1 AND status IN ('REQUEST_HOLD', 'APPROVED')`, [requestId, now],
  );
  await resolveRequestImpacts(client, { requestId, now, actorId: applicantId, resolution: 'CANCELLED' });
  return rows[0];
}
