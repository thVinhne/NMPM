import { AppError } from '../../common/errors.js';
import { localDateString } from '../../common/tz.js';
import { checkVersion, required } from './room.service.js';
import { convertSlots } from './slot-conversion.js';
import { addsBusyTime, checkImpact, reconcile, record, weeklyRanges } from './impact.service.js';
import * as repo from './schedule.repository.js';

export async function confirm({ client, db, log }, data) {
  await db.lockRooms(client, [data.roomId]);
  const before = await repo.coverage(client, data);
  await repo.upsertCoverage(client, data);
  await log('schedule_coverage', data.roomId + ':' + data.date, before, data);
  return data;
}

export async function confirmCoverage(ctx, data) {
  await confirm(ctx, data);
  await reconcile(ctx, data.roomId);
  return data;
}

function interval(data, isClass) {
  const { startsAt, endsAt } = data.slots ? convertSlots(data.slots) : data;
  if (!(endsAt > startsAt) || (isClass && (startsAt.getTime() % 60000 || endsAt.getTime() % 60000 ||
      localDateString(startsAt) !== localDateString(endsAt)))) {
    throw new AppError('VALIDATION_ERROR', 400, 'Khoảng thời gian không hợp lệ');
  }
  return { startsAt, endsAt };
}

export async function write(ctx, table) {
  const { client, db, req, log } = ctx;
  const { id } = req.params;
  const input = req.body;
  const isClass = table === 'class_exam_schedule';
  const roomId = id ? required(await repo.get(client, table, id)).roomId : input.roomId;
  await db.lockRooms(client, [roomId]);
  // Re-read after taking the room lock to check the latest committed version.
  const before = id ? required(await repo.get(client, table, id)) : null;
  if (before) {
    checkVersion(before, input.version);
    if (before.blockType === 'INCIDENT' || before.incidentId) {
      throw new AppError('FORBIDDEN', 403, 'Khoảng chặn này do mô-đun sự cố quản lý');
    }
  }
  const data = { ...before, ...input };
  const { startsAt, endsAt } = interval(data, isClass);
  const ranges = weeklyRanges({ roomId, startsAt, endsAt }, input.repeatWeeks);
  // A withdrawal, shorter interval or description edit requires no confirmation.
  const affected = addsBusyTime(before, { startsAt, endsAt, active: data.active })
    ? await checkImpact(ctx, ranges) : new Set();
  const items = [];
  let impactEventId;
  for (const range of ranges) {
    const saved = await repo.save(client, table, { ...data, ...range });
    if (!saved) throw new AppError('STALE_VERSION', 409, 'Dữ liệu đã thay đổi');
    const auditLogId = await log(table, saved.id, before, saved);
    if (affected.has(range)) {
      saved.impactEventId = await record(ctx, range, auditLogId, 'SCHEDULE_CHANGE', saved.content ?? saved.reason);
      impactEventId ??= saved.impactEventId;
    }
    const date = localDateString(range.startsAt);
    if (input.coverage) await confirm(ctx, { roomId, date, ...input.coverage });
    items.push(saved);
  }
  // Sửa, rút lịch hoặc xác nhận lịch đầy đủ có thể làm hồ sơ đang gắn cờ hợp lệ trở lại.
  if (before || input.coverage) await reconcile(ctx, roomId);
  return isClass && !id ? { items, impactEventId } : items[0];
}

export async function updateConfig({ client, req, log }) {
  const before = required(await repo.config(client, true));
  checkVersion(before, req.body.version);
  const after = await repo.setConfig(client, req.body.valueMinutes, req.user.id);
  await log('app_config', 'HOLD_MINUTES', before, after);
  return after;
}
