export async function lockHold(client, holdId) {
  // Giữ ổn định phòng hiện tại trước khi khóa các phòng theo thứ tự ID.
  await client.query('SELECT pg_advisory_xact_lock($1::bigint)', [holdId]);
}

// Xếp hàng các lần giữ chỗ của cùng một người, để hai yêu cầu song song không cùng giữ hai phòng.
export async function lockApplicant(client, applicantId) {
  await client.query('SELECT pg_advisory_xact_lock(10, hashtext($1::text))', [applicantId]);
}

export async function listTempHoldRoomIds(client, applicantId) {
  const { rows } = await client.query(
    "SELECT room_id FROM room_booking WHERE applicant_id = $1 AND status = 'TEMP_HOLD'", [applicantId],
  );
  return rows.map((row) => Number(row.room_id));
}

export async function releaseTempHolds(client, applicantId, now) {
  const { rows } = await client.query(
    `UPDATE room_booking SET status = CASE WHEN hold_expires_at < $2 THEN 'EXPIRED' ELSE 'RELEASED' END, ended_at = $2
     WHERE applicant_id = $1 AND status = 'TEMP_HOLD'
     RETURNING id, room_id AS "roomId", status`, [applicantId, now],
  );
  return rows;
}

export async function locateHold(client, holdId) {
  const { rows } = await client.query(
    'SELECT room_id AS "roomId", applicant_id AS "applicantId" FROM room_booking WHERE id = $1', [holdId],
  );
  return rows[0];
}

export async function readLockedHold(client, holdId) {
  const { rows } = await client.query(
    `SELECT b.id, b.room_id AS "roomId", b.day_part_code AS "dayPartCode", b.attendee_count AS "attendeeCount",
       b.starts_at AS "startsAt", b.ends_at AS "endsAt", b.status,
       b.hold_expires_at AS "holdExpiresAt", b.created_at AS "createdAt",
       (SELECT count(*)::int + 1 FROM audit_log a
        WHERE a.object_type = 'HOLD' AND a.object_id = b.id::text AND a.action = 'HOLD_UPDATE') AS version
     FROM room_booking b WHERE b.id = $1 FOR UPDATE OF b`, [holdId],
  );
  return rows[0];
}

export async function getHoldEquipment(client, holdId) {
  const { rows } = await client.query(
    `SELECT equipment_id AS "equipmentId", quantity
     FROM hold_equipment WHERE booking_id = $1 ORDER BY equipment_id`, [holdId],
  );
  return rows;
}

export async function readSuitableRoom(client, { roomId, attendeeCount, equipment }) {
  const { rows } = await client.query(
    `SELECT r.code, r.name,
       (r.status = 'ACTIVE' AND r.capacity >= $2 AND NOT EXISTS (
         SELECT 1 FROM jsonb_to_recordset($3::jsonb) AS need("equipmentId" bigint, quantity int)
         WHERE NOT EXISTS (
           SELECT 1 FROM room_equipment re
           WHERE re.room_id = r.id AND re.equipment_id = need."equipmentId" AND re.quantity >= need.quantity
         )
       )) AS suitable
     FROM room r WHERE r.id = $1`, [roomId, attendeeCount, JSON.stringify(equipment)],
  );
  return rows[0];
}

export async function readHoldMinutes(client) {
  const { rows } = await client.query("SELECT value_minutes FROM app_config WHERE key = 'HOLD_MINUTES'");
  return rows[0]?.value_minutes ?? 15;
}

export async function insertHold(client, { roomId, applicantId, dayPartCode, attendeeCount, startsAt, endsAt }, holdExpiresAt, now) {
  const { rows } = await client.query(
    `INSERT INTO room_booking (room_id, applicant_id, day_part_code, attendee_count,
                               starts_at, ends_at, status, hold_expires_at, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, 'TEMP_HOLD', $7, $8) RETURNING id`,
    [roomId, applicantId, dayPartCode, attendeeCount, startsAt, endsAt, holdExpiresAt, now],
  );
  return rows[0].id;
}

export async function updateHoldBooking(client, holdId, { roomId, dayPartCode, attendeeCount, startsAt, endsAt }) {
  await client.query(
    `UPDATE room_booking SET room_id = $2, day_part_code = $3, attendee_count = $4, starts_at = $5, ends_at = $6
     WHERE id = $1`, [holdId, roomId, dayPartCode, attendeeCount, startsAt, endsAt],
  );
}

export async function setHoldEquipment(client, holdId, equipment) {
  await client.query('DELETE FROM hold_equipment WHERE booking_id = $1', [holdId]);
  await client.query(
    `INSERT INTO hold_equipment (booking_id, equipment_id, quantity)
     SELECT $1, "equipmentId", quantity FROM jsonb_to_recordset($2::jsonb) AS need("equipmentId" bigint, quantity int)`,
    [holdId, JSON.stringify(equipment)],
  );
}

export async function finishHold(client, holdId, status, now) {
  await client.query('UPDATE room_booking SET status = $2, ended_at = $3 WHERE id = $1', [holdId, status, now]);
}
