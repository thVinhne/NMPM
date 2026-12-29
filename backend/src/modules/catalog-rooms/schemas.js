import { z } from 'zod';

export const id = z.number().int().positive();
export const positive = id.max(2147483647);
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
  buildingId: id, code: text, name: text, floor: z.int32(), capacity: positive,
  status: status.optional(), outOfServiceReason: text.nullable().optional(),
  equipment: z.array(z.strictObject({ equipmentId: id, quantity: positive }))
    .refine(items => new Set(items.map(i => i.equipmentId)).size === items.length).optional(),
});
export const edit = schema => schema.partial().extend({ version: positive })
  .refine(data => Object.keys(data).length > 1, 'Thiếu trường cần cập nhật');
