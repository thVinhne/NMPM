const fields = `id, email, full_name AS "fullName", phone, default_unit_name AS "defaultUnitName",
                role, status, created_at AS "createdAt", version`;

function account(row) {
  return row && { ...row, id: Number(row.id) };
}

export async function insert(client, input, hash) {
  const { rows } = await client.query(
    `INSERT INTO account (email, full_name, phone, default_unit_name, password_hash, role)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${fields}`,
    [input.email, input.fullName, input.phone, input.defaultUnitName, hash, input.role],
  );
  return account(rows[0]);
}

// Include scopes in one query for both list and detail responses.
export async function list(client, query = '', id = null) {
  const { rows } = await client.query(
    `SELECT ${fields}, COALESCE((
       SELECT json_agg(json_build_object('campusId', campus_id, 'buildingId', building_id) ORDER BY s.id)
       FROM management_scope s WHERE s.staff_id = account.id
     ), '[]'::json) AS scopes FROM account
     WHERE ($2::bigint IS NULL OR id = $2)
       AND (strpos(lower(full_name), lower($1)) > 0 OR strpos(lower(email), lower($1)) > 0)
     ORDER BY id`, [query, id],
  );
  return rows.map(account);
}

export async function replaceScopes(client, id, scopes) {
  await client.query('DELETE FROM management_scope WHERE staff_id = $1', [id]);
  if (scopes.length) {
    await client.query(
      `INSERT INTO management_scope (staff_id, campus_id, building_id)
       SELECT $1, "campusId", "buildingId" FROM jsonb_to_recordset($2::jsonb)
       AS scope("campusId" bigint, "buildingId" bigint)`, [id, JSON.stringify(scopes)],
    );
  }
}

export async function update(client, data, hash) {
  await client.query(
    `UPDATE account SET email=$2, full_name=$3, phone=$4, default_unit_name=$5,
       role=$6, status=$7, password_hash=COALESCE($8,password_hash), version=version+1
     WHERE id=$1`,
    [data.id, data.email, data.fullName, data.phone, data.defaultUnitName, data.role, data.status, hash],
  );
}

// Khóa tài khoản đích cùng mọi ADMIN theo thứ tự id để các thao tác quản trị chạy lần lượt.
// NO KEY UPDATE không xung đột với khóa ngoại audit_log.actor_id nên không gây deadlock.
export async function lockForChange(client, id) {
  await client.query(
    `SELECT id FROM account WHERE id=$1 OR role='ADMIN' ORDER BY id FOR NO KEY UPDATE`, [id],
  );
}

export async function credentials(client, email) {
  // Serialize login against password resets, role changes and account locks.
  const { rows } = await client.query(
    `SELECT id, full_name AS "fullName", role, status, password_hash AS "passwordHash"
     FROM account WHERE lower(email) = $1 FOR UPDATE`, [email],
  );
  return account(rows[0]);
}

export async function passwordHash(client, email) {
  const { rows } = await client.query('SELECT password_hash AS hash FROM account WHERE lower(email) = $1', [email]);
  return rows[0]?.hash;
}

export async function get(client, id) {
  const { rows } = await client.query(
    `SELECT ${fields} FROM account WHERE id = $1`, [id],
  );
  return account(rows[0]);
}
