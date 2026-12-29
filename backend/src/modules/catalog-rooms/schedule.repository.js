const fields = {
  class_exam_schedule: 'kind, content',
  room_block: 'block_type AS "blockType", reason, incident_id AS "incidentId"',
};
const returning = table => `id, room_id AS "roomId", ${fields[table]}, starts_at AS "startsAt",
  ends_at AS "endsAt", active, version`;

function mapRow(row) {
  if (!row) return null;
  if (row.incidentId) row.incidentId = Number(row.incidentId);
  return { ...row, id: Number(row.id), roomId: Number(row.roomId) };
}

export async function list(client, table, { roomId, date }) {
  const { rows } = await client.query(
    `SELECT ${returning(table)} FROM ${table}
     WHERE ($1::bigint IS NULL OR room_id=$1)
       AND ($2::date IS NULL OR (starts_at < (($2::date+1)::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')
         AND ends_at >= ($2::date::timestamp AT TIME ZONE 'Asia/Ho_Chi_Minh')))
     ORDER BY starts_at, id`, [roomId, date],
  );
  return rows.map(mapRow);
}

export async function get(client, table, id) {
  const { rows } = await client.query(`SELECT ${returning(table)} FROM ${table} WHERE id=$1`, [id]);
  return mapRow(rows[0]);
}

export async function save(client, table, data) {
  const [key, description] = table === 'room_block' ? ['block_type', 'reason'] : ['kind', 'content'];
  const values = [data.blockType ?? data.kind, data.reason ?? data.content, data.startsAt, data.endsAt];
  const sql = data.id
    ? `UPDATE ${table} SET ${key}=$1,${description}=$2,starts_at=$3,ends_at=$4,active=$5,version=version+1
       WHERE id=$6 AND version=$7`
    : `INSERT INTO ${table} (${key},${description},starts_at,ends_at,room_id) VALUES ($1,$2,$3,$4,$5)`;
  if (data.id) values.push(data.active, data.id, data.version);
  else values.push(data.roomId);
  const { rows } = await client.query(sql + ' RETURNING ' + returning(table), values);
  return mapRow(rows[0]);
}

export async function coverage(client, { roomId, date }) {
  const { rows } = await client.query(
    `SELECT class_complete AS "classComplete", exam_complete AS "examComplete"
     FROM schedule_coverage WHERE room_id=$1 AND date=$2`, [roomId, date],
  );
  return rows[0] && { roomId, date, ...rows[0] };
}

export function upsertCoverage(client, { roomId, date, classComplete, examComplete }) {
  return client.query(
    `INSERT INTO schedule_coverage (room_id,date,class_complete,exam_complete) VALUES ($1,$2,$3,$4)
     ON CONFLICT (room_id,date) DO UPDATE SET class_complete=$3, exam_complete=$4, updated_at=now()`,
    [roomId, date, classComplete, examComplete],
  );
}

export async function config(client, lock = false) {
  const { rows } = await client.query(
    `SELECT value_minutes AS "valueMinutes", version FROM app_config WHERE key='HOLD_MINUTES'
     ${lock ? 'FOR UPDATE' : ''}`,
  );
  return rows[0];
}

export async function setConfig(client, minutes, actor) {
  const { rows } = await client.query(
    `UPDATE app_config SET value_minutes=$1, updated_by=$2, updated_at=now(), version=version+1
     WHERE key='HOLD_MINUTES' RETURNING value_minutes AS "valueMinutes", version`, [minutes, actor],
  );
  return rows[0];
}
