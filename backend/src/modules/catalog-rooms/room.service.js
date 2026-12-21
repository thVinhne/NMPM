import { AppError } from '../../common/errors.js';
import * as repo from './room.repository.js';

export function required(row) {
  if (!row) throw new AppError('NOT_FOUND', 404, 'Không tìm thấy dữ liệu');
  return row;
}

export function checkVersion(row, version) {
  if (row.version !== version) throw new AppError('STALE_VERSION', 409, 'Dữ liệu đã thay đổi');
}

export async function save({ client, db, log }, table, id, input) {
  if (id && table === 'room') await db.lockRooms(client, [id]);
  const before = id ? required(await repo.get(client, table, id, true)) : null;
  if (table === 'room') {
    if (before) checkVersion(before, input.version);
    const merged = { status: 'ACTIVE', ...before, ...input };
    if (merged.status === 'OUT_OF_SERVICE' && !merged.outOfServiceReason) {
      throw new AppError('VALIDATION_ERROR', 400, 'Cần lý do ngừng hoạt động', {
        fields: [{ path: 'outOfServiceReason', message: 'Thiếu lý do' }],
      });
    }
    if (merged.status === 'ACTIVE') input.outOfServiceReason = null;
  }
  const after = await repo.save(client, table, input, id);
  await log(table, after.id, before, after);
  return after;
}
