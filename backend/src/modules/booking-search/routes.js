import { Router } from 'express';
import { z } from 'zod';
import { auditCorrelation } from '../../common/booking-write.js';
import { DAY_PARTS } from '../../common/time-rules.js';
import { holdController } from './hold.controller.js';
import { searchController } from './search.controller.js';

const id = z.int().positive();
const quantity = z.int32().positive();
const timestamp = z.iso.datetime({ offset: true }).pipe(z.coerce.date());

const bookingFields = z.object({
  dayPartCode: z.enum(Object.keys(DAY_PARTS)),
  startsAt: timestamp,
  endsAt: timestamp,
  attendeeCount: quantity,
  equipment: z.array(z.object({ equipmentId: id, quantity })),
});

const roomSearchSchema = bookingFields.extend({
  campusId: id.optional(),
  buildingId: id.optional(),
  floor: z.int32().optional(),
});

const holdBody = bookingFields.extend({
  roomId: id,
  equipment: bookingFields.shape.equipment.refine(
    (items) => new Set(items.map(({ equipmentId }) => equipmentId)).size === items.length,
    'Mỗi thiết bị chỉ được khai báo một lần',
  ),
});
const holdPatch = holdBody.partial().extend({ version: quantity });
const holdParams = z.object({ id: z.coerce.number().pipe(id) });

export function routes(ctx) {
  const router = Router();
  const { requireAuth, requireRole, validate } = ctx.middleware;
  const applicant = [requireAuth, requireRole('APPLICANT')];
  const holds = holdController(ctx);
  router.post('/room-search', applicant, validate(roomSearchSchema, 'body'), searchController(ctx));
  router.post('/holds', applicant, auditCorrelation, validate(holdBody, 'body'), holds.create);
  router.patch('/holds/:id', applicant, auditCorrelation,
    validate(holdParams, 'params'), validate(holdPatch, 'body'), holds.update);
  router.delete('/holds/:id', applicant, auditCorrelation, validate(holdParams, 'params'), holds.release);
  return router;
}
