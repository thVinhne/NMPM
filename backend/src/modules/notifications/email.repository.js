export async function insert(client, { auditLogId, requestId, kind, recipient, content }) {
  const { rows } = await client.query(
    `INSERT INTO email_outbox (audit_log_id, request_id, kind, recipient, content, next_attempt_at)
     VALUES ($1,$2,$3,$4,$5,now())
     ON CONFLICT (audit_log_id,kind,recipient) DO NOTHING RETURNING id`,
    [auditLogId, requestId, kind, recipient, content],
  );
  return rows.length ? Number(rows[0].id) : null;
}

const emailFields = `e.id, e.audit_log_id AS "auditLogId", e.request_id AS "requestId",
  b.code AS "requestCode", e.kind, e.recipient, e.status, e.attempt_count AS "attemptCount",
  e.created_at AS "createdAt", e.next_attempt_at AS "nextAttemptAt",
  e.accepted_at AS "acceptedAt", e.last_error AS "lastError"`;

function mapEmail(row) {
  return { ...row, id: Number(row.id), auditLogId: Number(row.auditLogId), requestId: Number(row.requestId) };
}

export async function listEmails(client, statuses) {
  const { rows } = await client.query(
    `SELECT ${emailFields} FROM email_outbox e JOIN booking_request b ON b.id=e.request_id
     WHERE e.status=ANY($1::varchar[]) ORDER BY e.created_at DESC, e.id DESC`, [statuses],
  );
  return rows.map(mapEmail);
}

export async function getEmail(client, id) {
  // Read the outbox and its attempts in the same snapshot while workers may be updating them.
  const { rows } = await client.query(
    `SELECT ${emailFields}, e.content, a.attempt_no AS "attemptNo", a.started_at AS "startedAt",
       a.ended_at AS "endedAt", a.result, a.provider_request_id AS "providerRequestId", a.error
     FROM email_outbox e JOIN booking_request b ON b.id=e.request_id
     LEFT JOIN email_attempt a ON a.email_id=e.id WHERE e.id=$1 ORDER BY a.attempt_no`, [id],
  );
  if (!rows.length) return null;
  const attempts = [];
  let email;
  for (const { attemptNo, startedAt, endedAt, result, providerRequestId, error, ...summary } of rows) {
    email ??= mapEmail(summary);
    if (attemptNo != null) attempts.push({ attemptNo, startedAt, endedAt, result, providerRequestId, error });
  }
  return { ...email, attempts };
}

export async function claim(client, now, leaseUntil) {
  const { rows } = await client.query(
    `SELECT id, status FROM email_outbox
     WHERE (status='PENDING' AND next_attempt_at <= $1 AND attempt_count < 4)
        OR (status='SENDING' AND lease_until <= $1)
     ORDER BY coalesce(lease_until,next_attempt_at), id LIMIT 20 FOR UPDATE SKIP LOCKED`, [now],
  );
  const expired = rows.filter(row => row.status === 'SENDING').map(row => row.id);
  if (expired.length) {
    // The remote side may have accepted these messages before the worker stopped.
    await client.query(
      `UPDATE email_attempt SET result='UNKNOWN', ended_at=$2, error='LEASE_EXPIRED'
       WHERE email_id=ANY($1::bigint[]) AND result='SENDING'`, [expired, now],
    );
    await client.query(
      `UPDATE email_outbox SET status='UNKNOWN', lease_until=NULL, lease_token=NULL,
       next_attempt_at=NULL, last_error='LEASE_EXPIRED' WHERE id=ANY($1::bigint[])`, [expired],
    );
  }
  const ids = rows.filter(row => row.status === 'PENDING').map(row => row.id);
  if (!ids.length) return [];
  const claimed = await client.query(
    `WITH jobs AS (
       UPDATE email_outbox SET status='SENDING', lease_token=gen_random_uuid(), lease_until=$2,
         next_attempt_at=NULL, attempt_count=attempt_count+1 WHERE id=ANY($1::bigint[])
       RETURNING id, recipient, kind, content, attempt_count, lease_token
     ), attempts AS (
       INSERT INTO email_attempt (email_id,attempt_no,started_at,result)
       SELECT id,attempt_count,$3,'SENDING' FROM jobs
     ) SELECT * FROM jobs`, [ids, leaseUntil, now],
  );
  return claimed.rows;
}

export async function finish(client, job, now, { status, next, result, error, providerId }) {
  const updated = await client.query(
    `UPDATE email_outbox SET status=$3::varchar, next_attempt_at=$4, last_error=$5,
       accepted_at=CASE WHEN $3='ACCEPTED' THEN $6::timestamptz END, lease_token=NULL, lease_until=NULL
     WHERE id=$1 AND lease_token=$2 AND status='SENDING' AND lease_until > $6`,
    [job.id, job.lease_token, status, next, error, now],
  );
  if (!updated.rowCount) return;
  await client.query(
    `UPDATE email_attempt SET ended_at=$3, result=$4, error=$5, provider_request_id=$6
     WHERE email_id=$1 AND attempt_no=$2 AND result='SENDING'`,
    [job.id, job.attempt_count, now, result, error, providerId],
  );
}
