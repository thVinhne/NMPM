import { summaryFields } from './request.repository.js';

export async function readQueue(client, roomIds, { query, unitName, from, until }) {
  const { rows } = await client.query(
    `SELECT ${summaryFields} FROM booking_request r JOIN room current_room ON current_room.id = r.current_room_id
     WHERE r.status = 'PENDING' AND r.current_room_id = ANY($1::bigint[])
       AND ($2::text IS NULL OR strpos(lower(r.code), lower($2)) > 0 OR strpos(lower(r.activity_name), lower($2)) > 0)
       AND ($3::text IS NULL OR strpos(lower(r.unit_name), lower($3)) > 0)
       AND ($4::timestamptz IS NULL OR r.starts_at >= $4)
       AND ($5::timestamptz IS NULL OR r.starts_at < $5)
     ORDER BY r.submitted_at, r.id`, [roomIds, query ?? null, unitName ?? null, from ?? null, until ?? null],
  );
  return rows;
}

export async function readApplicant(client, applicantId) {
  const { rows } = await client.query('SELECT id, full_name AS "fullName", email, phone FROM account WHERE id = $1', [applicantId]);
  const row = rows[0];
  return { ...row, id: Number(row.id) };
}

export async function rejectBooking(client, { requestId, reasonType, reason, now }) {
  const { rows } = await client.query(
    `UPDATE booking_request SET status = 'REJECTED', reject_reason_type = $2, reject_reason = $3, version = version + 1
     WHERE id = $1 RETURNING id, status, version`, [requestId, reasonType, reason],
  );
  await client.query(
    "UPDATE room_booking SET status = 'RELEASED', ended_at = $2 WHERE request_id = $1 AND status = 'REQUEST_HOLD'", [requestId, now],
  );
  return rows[0];
}
