import { Router } from 'express';
import { z } from 'zod';
import { DAY_PARTS } from '../../common/time-rules.js';
import { searchController } from './search.controller.js';

const id = z.int().positive();
const quantity = z.int32().positive();
const timestamp = z.iso.datetime({ offset: true }).pipe(z.coerce.date());

const roomSearchSchema = z.object({
  dayPartCode: z.enum(Object.keys(DAY_PARTS)),
  startsAt: timestamp,
  endsAt: timestamp,
  attendeeCount: quantity,
  equipment: z.array(z.object({ equipmentId: id, quantity })),
  campusId: id.optional(),
  buildingId: id.optional(),
  floor: z.int32().optional(),
});

export function routes(ctx) {
  const router = Router();
  const { requireAuth, requireRole, validate } = ctx.middleware;
  router.post('/room-search', requireAuth, requireRole('APPLICANT'),
    validate(roomSearchSchema, 'body'), searchController(ctx));
  return router;
}
