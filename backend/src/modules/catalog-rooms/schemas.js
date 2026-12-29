import { z } from 'zod';
import { weeks } from './slot-conversion.js';

export const id = z.number().int().positive();
export const positive = id.max(2147483647);
const count = z.int().nonnegative();
export const confirmedImpact = z.strictObject({
  invalidatedHolds: count, pending: count, approved: count,
}).optional();
const time = z.iso.datetime({ offset: true }).transform(value => new Date(value));
const unsuitableFor = z.strictObject({
  capacity: positive.optional(),
  equipment: z.array(z.strictObject({ equipmentId: id, quantity: count })).min(1).optional(),
}).refine(data => data.capacity || data.equipment);
export const preview = z.strictObject({
  kind: z.enum(['ROOM', 'SCHEDULE', 'BLOCK']), roomId: id,
  startsAt: time, endsAt: time.nullable(), unsuitableFor: unsuitableFor.optional(),
  repeatWeeks: weeks.optional(), id: id.optional(), active: z.boolean().optional(),
}).refine(data => data.endsAt === null ? data.kind === 'ROOM' : data.endsAt > data.startsAt)
  .refine(data => !data.unsuitableFor || data.kind === 'ROOM')
  .refine(data => !data.repeatWeeks || (data.kind === 'SCHEDULE' && !data.id))
  .refine(data => !data.id || data.kind !== 'ROOM')
  .refine(data => data.active === undefined || data.id);
export const text = z.string().trim().min(1).max(100).regex(/^[^\0]+$/);
export const queryId = z.string().regex(/^[1-9]\d*$/).transform(Number).pipe(id);
export const params = z.object({ id: queryId });
const status = z.enum(['ACTIVE', 'OUT_OF_SERVICE']);
export const search = z.object({
  query: text.optional(), buildingId: queryId.optional(), status: status.optional(),
});
export const filter = z.object({ activeOnly: z.enum(['true', 'false']).optional() });
export const catalogs = {
  campus: z.strictObject({ code: text, name: text }),
  building: z.strictObject({ campusId: id, code: text, name: text }),
  equipment: z.strictObject({ name: text, active: z.boolean().optional() }),
};
export const room = z.strictObject({
  confirmedImpact,
  buildingId: id, code: text, name: text, floor: z.int32(), capacity: positive,
  status: status.optional(), outOfServiceReason: text.nullable().optional(),
  equipment: z.array(z.strictObject({ equipmentId: id, quantity: positive }))
    .refine(items => new Set(items.map(i => i.equipmentId)).size === items.length).optional(),
});
export const edit = schema => schema.partial().extend({ version: positive })
  .refine(data => Object.keys(data).some(key => !['version', 'confirmedImpact'].includes(key)),
    'Thiếu trường cần cập nhật');
