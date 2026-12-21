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
