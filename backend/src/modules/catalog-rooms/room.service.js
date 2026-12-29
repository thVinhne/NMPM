import { AppError } from '../../common/errors.js';
import * as repo from './room.repository.js';
import { checkImpact, reconcile, record, roomChange } from './impact.service.js';

export function required(row) {
  if (!row) throw new AppError('NOT_FOUND', 404, 'Không tìm thấy dữ liệu');
  return row;
}

export function checkVersion(row, version) {
  if (row.version !== version) throw new AppError('STALE_VERSION', 409, 'Dữ liệu đã thay đổi');
}

export async function save(ctx, table, id, input) {
  const { client, db, log, clock } = ctx;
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
    // Loại đã ngừng không được chọn mới; loại phòng đang có thì vẫn giữ được.
    const attached = new Set(before?.equipment.map(item => item.equipmentId));
    const added = (input.equipment ?? []).map(item => item.equipmentId).filter(key => !attached.has(key));
    if (added.length && (await repo.inactiveEquipment(client, added)).length) {
      throw new AppError('VALIDATION_ERROR', 400, 'Thiết bị đã ngừng sử dụng', {
        fields: [{ path: 'equipment', message: 'Không chọn mới được thiết bị đã ngừng sử dụng' }],
      });
    }
  }
  const change = table === 'room' && roomChange(before, input, clock.now());
  const affected = await checkImpact(ctx, change ? [change] : []);
  const after = await repo.save(client, table, input, id);
  const auditLogId = await log(table, after.id, before, after);
  if (affected.size) {
    after.impactEventId = await record(ctx, change, auditLogId, 'ROOM_CHANGE',
      change.unsuitableFor ? 'Giảm sức chứa hoặc trang bị phòng' : after.outOfServiceReason);
  }
  if (table === 'room' && before) await reconcile(ctx, after.id);
  return after;
}
