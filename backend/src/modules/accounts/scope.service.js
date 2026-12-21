const accessible = `
  FROM room r JOIN building b ON b.id = r.building_id
  WHERE EXISTS (
    SELECT 1 FROM management_scope s
    JOIN account a ON a.id = s.staff_id AND a.role = 'STAFF' AND a.status = 'ACTIVE'
    WHERE s.staff_id = $1 AND s.campus_id = b.campus_id
      AND (s.building_id IS NULL OR s.building_id = b.id)
  )`;

export async function staffCanAccessRoom(client, staffId, roomId) {
  const result = await client.query(`SELECT 1 ${accessible} AND r.id = $2`, [staffId, roomId]);
  return result.rowCount > 0;
}

export async function listStaffRoomIds(client, staffId) {
  const { rows } = await client.query(`SELECT r.id ${accessible} ORDER BY r.id`, [staffId]);
  return rows.map(row => Number(row.id));
}
