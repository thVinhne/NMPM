// Column names come only from these definitions, never from request keys.
const columns = {
  campus: ['code', 'name'],
  building: ['campusId', 'code', 'name'],
  equipment: ['name', 'active'],
  room: ['buildingId', 'code', 'name', 'floor', 'capacity', 'status', 'outOfServiceReason'],
};
const sqlName = key => key.replace(/[A-Z]/g, c => '_' + c.toLowerCase());
function fields(table) {
  const names = columns[table].map(key => sqlName(key) + ' AS "' + key + '"');
  if (table === 'room') names.push('version');
  return 'id, ' + names.join(', ');
}

function mapRow(row) {
  if (!row) return null;
  for (const key of ['id', 'campusId', 'buildingId']) if (row[key]) row[key] = Number(row[key]);
  return row;
}

export async function list(client, table, filters) {
  let where = '';
  let values = [];
  if (table === 'room') {
    where = `WHERE ($1::bigint IS NULL OR building_id=$1) AND ($2::text IS NULL OR status=$2)
      AND ($3::text IS NULL OR strpos(lower(code),lower($3))>0 OR strpos(lower(name),lower($3))>0)`;
    values = [filters.buildingId, filters.status, filters.query];
  } else if (table === 'equipment' && filters.activeOnly === 'true') {
    where = 'WHERE active';
  }
  const { rows } = await client.query(`SELECT ${fields(table)} FROM ${table} ${where} ORDER BY id`, values);
  return rows.map(mapRow);
}

export async function get(client, table, id, lock = false) {
  const { rows } = await client.query(
    `SELECT ${fields(table)} FROM ${table} WHERE id=$1 ${lock ? 'FOR UPDATE' : ''}`, [id],
  );
  const row = mapRow(rows[0]);
  if (row && table === 'room') {
    const result = await client.query(
      `SELECT e.id AS "equipmentId", e.name, re.quantity FROM room_equipment re
       JOIN equipment e ON e.id=re.equipment_id WHERE room_id=$1 ORDER BY e.id`, [id],
    );
    row.equipment = result.rows.map(item => ({ ...item, equipmentId: Number(item.equipmentId) }));
  }
  return row;
}

export async function save(client, table, data, id) {
  const keys = columns[table].filter(key => data[key] !== undefined);
  const values = keys.map(key => data[key]);
  let sql;
  if (id) {
    const sets = keys.map((key, i) => sqlName(key) + '=$' + (i + 1));
    if (table === 'room') sets.push('version=version+1');
    sql = `UPDATE ${table} SET ${sets.join(',')} WHERE id=$${values.push(id)}`;
  } else {
    const params = keys.map((_, i) => '$' + (i + 1));
    sql = `INSERT INTO ${table} (${keys.map(sqlName)}) VALUES (${params})`;
  }
  const { rows } = await client.query(sql + ' RETURNING id', values);
  const savedId = Number(rows[0].id);
  if (table === 'room' && data.equipment) {
    await client.query('DELETE FROM room_equipment WHERE room_id=$1', [savedId]);
    await client.query(
      `INSERT INTO room_equipment (room_id,equipment_id,quantity)
       SELECT $1, "equipmentId", quantity FROM jsonb_to_recordset($2::jsonb)
       AS items("equipmentId" bigint, quantity int)`, [savedId, JSON.stringify(data.equipment)],
    );
  }
  return get(client, table, savedId);
}

export async function inactiveEquipment(client, ids) {
  const { rows } = await client.query('SELECT id FROM equipment WHERE id = ANY($1::bigint[]) AND NOT active', [ids]);
  return rows.map(row => Number(row.id));
}
