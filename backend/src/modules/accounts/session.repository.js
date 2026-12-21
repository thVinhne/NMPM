export function insert(client, accountId, hash, now, expiresAt) {
  return client.query(
    'INSERT INTO session (account_id, token_hash, created_at, expires_at) VALUES ($1,$2,$3,$4)',
    [accountId, hash, now, expiresAt],
  );
}

export async function activeAccount(client, hash, now) {
  const { rows } = await client.query(
    `SELECT a.id, a.role, a.status FROM session s JOIN account a ON a.id = s.account_id
     WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > $2 AND a.status = 'ACTIVE'`,
    [hash, now],
  );
  return rows[0] && { ...rows[0], id: Number(rows[0].id) };
}

export function revoke(client, accountId, now, hash = null) {
  return client.query(
    `UPDATE session SET revoked_at = $2 WHERE account_id = $1 AND revoked_at IS NULL
     AND ($3::text IS NULL OR token_hash = $3)`,
    [accountId, now, hash],
  );
}
