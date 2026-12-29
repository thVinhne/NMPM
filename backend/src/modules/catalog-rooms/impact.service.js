import { AppError } from '../../common/errors.js';
import * as rooms from './room.repository.js';
import * as schedules from './schedule.repository.js';

const empty = () => ({ invalidatedHolds: 0, pending: 0, approved: 0 });
const keys = Object.keys(empty());

export function roomChange(before, input, now) {
  if (!before) return null;
  const range = { roomId: before.id, startsAt: now, endsAt: null };
  if (input.status === 'OUT_OF_SERVICE' && before.status !== 'OUT_OF_SERVICE') return range;

  const unsuitableFor = {};
  if (input.capacity < before.capacity) unsuitableFor.capacity = input.capacity;
  if (input.equipment) {
    // A replacement list omitting an existing item reduces its available quantity to zero.
    const quantities = new Map(input.equipment.map(item => [item.equipmentId, item.quantity]));
    const reduced = [];
    for (const { equipmentId, quantity } of before.equipment) {
      const next = quantities.get(equipmentId) ?? 0;
      if (next < quantity) reduced.push({ equipmentId, quantity: next });
    }
    if (reduced.length) unsuitableFor.equipment = reduced;
  }
  return Object.keys(unsuitableFor).length ? { ...range, unsuitableFor } : null;
}

export function weeklyRanges({ roomId, startsAt, endsAt }, weeks = 1) {
  // Asia/Ho_Chi_Minh has a fixed UTC offset.
  return Array.from({ length: weeks }, (_, index) => {
    const offset = index * 7 * 86400000;
    return { roomId, startsAt: new Date(+startsAt + offset), endsAt: new Date(+endsAt + offset) };
  });
}

async function calculate({ client, impact }, ranges) {
  const total = empty();
  const affected = new Set();
  for (const range of ranges) {
    const counts = await impact.previewImpact(client, range);
    for (const key of keys) total[key] += counts[key];
    if (keys.some(key => counts[key] > 0)) affected.add(range);
  }
  return { total, affected };
}

export function addsBusyTime(before, { startsAt, endsAt, active }) {
  return active !== false && (!before?.active || startsAt < before.startsAt || endsAt > before.endsAt);
}

export async function preview(ctx) {
  const { kind, repeatWeeks, id, active, ...range } = ctx.req.body;
  if (!await rooms.get(ctx.client, 'room', range.roomId)) {
    throw new AppError('NOT_FOUND', 404, 'Không tìm thấy phòng');
  }
  if (id) {
    const table = kind === 'SCHEDULE' ? 'class_exam_schedule' : 'room_block';
    const before = await schedules.get(ctx.client, table, id);
    if (!before || before.roomId !== range.roomId) {
      throw new AppError('NOT_FOUND', 404, 'Không tìm thấy lịch hoặc khoảng chặn của phòng');
    }
    if (!addsBusyTime(before, { ...range, active: active ?? before.active })) return empty();
  }
  const ranges = kind === 'SCHEDULE' ? weeklyRanges(range, repeatWeeks) : [range];
  return (await calculate(ctx, ranges)).total;
}

// Called under the room lock. Missing confirmation means the caller expects zero impact.
export async function checkImpact(ctx, ranges) {
  const { total, affected } = await calculate(ctx, ranges);
  const expected = ctx.req.body.confirmedImpact ?? empty();
  if (keys.some(key => total[key] !== expected[key])) {
    throw new AppError('CONFLICT', 409, 'Số lượt bị ảnh hưởng đã thay đổi', {
      reason: 'IMPACT_CHANGED', impact: total,
    });
  }
  return affected;
}

// Gọi sau thay đổi có thể làm phòng dùng lại được, khi đang giữ khóa phòng.
export function reconcile(ctx, roomId) {
  return ctx.impact.reconcileRoom(ctx.client, {
    roomId, actorId: ctx.req.user.id, now: ctx.clock.now(), correlationId: ctx.req.correlationId,
  });
}

export async function record(ctx, range, auditLogId, eventType, summary) {
  const result = await ctx.impact.recordImpact(ctx.client, {
    roomId: range.roomId, impactStartsAt: range.startsAt, impactEndsAt: range.endsAt,
    unsuitableFor: range.unsuitableFor, eventType, summary, auditLogId,
    actorId: ctx.req.user.id, now: ctx.clock.now(),
  });
  if (result.pendingRequestIds.length || result.approvedRequestIds.length) return Number(result.eventId);
}
