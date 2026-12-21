function snapshot(value) {
  if (value == null) return null;
  return JSON.stringify(value, (key, data) => {
    if (/^(password|token)(_?hash)?$/i.test(key)) {
      throw new Error('Không được ghi mật khẩu hoặc token vào nhật ký');
    }
    return data;
  });
}

export async function write(client, entry) {
  const { actorId, requestId, objectType, objectId, action, reason, before, after, correlationId } = entry;
  const { rows } = await client.query(
    `INSERT INTO audit_log (actor_id, request_id, object_type, object_id, action, reason,
                            data_before, data_after, correlation_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [actorId, requestId, objectType, objectId, action, reason, snapshot(before), snapshot(after), correlationId],
  );
  return Number(rows[0].id);
}
