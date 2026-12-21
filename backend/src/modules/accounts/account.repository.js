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

export async function credentials(client, email) {
  // Serialize login against password resets, role changes and account locks.
  const { rows } = await client.query(
    `SELECT id, full_name AS "fullName", role, status, password_hash AS "passwordHash"
     FROM account WHERE lower(email) = $1 FOR UPDATE`, [email],
  );
  return account(rows[0]);
}

export async function get(client, id, lock = false) {
  const { rows } = await client.query(
    `SELECT ${fields} FROM account WHERE id = $1 ${lock ? 'FOR UPDATE' : ''}`, [id],
  );
  return account(rows[0]);
}
