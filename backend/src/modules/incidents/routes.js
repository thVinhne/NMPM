import { Router } from 'express';
import { z } from 'zod';
import { auditCorrelation } from '../../common/booking-write.js';
import { incidentController } from './controller.js';

const id = z.int().positive();
const version = z.int32().positive();
const timestamp = z.iso.datetime({ offset: true }).pipe(z.coerce.date());
const param = z.object({ id: z.coerce.number().pipe(id) });
const filter = z.object({ eventId: z.coerce.number().pipe(id).optional() });
const description = z.string().trim().min(1).max(500);

const report = z.object({ roomId: id, startsAt: timestamp, endsAt: timestamp, description, eventId: id.optional() })
  .refine(({ startsAt, endsAt }) => endsAt > startsAt, { path: ['endsAt'], message: 'Giờ kết thúc phải sau giờ bắt đầu' });
const restore = z.object({ version, restoreFrom: timestamp, restoreTo: timestamp })
  .refine(({ restoreFrom, restoreTo }) => restoreTo > restoreFrom, { path: ['restoreTo'], message: 'Giờ kết thúc phải sau giờ bắt đầu' });
const move = z.object({ newRoomId: id, reason: description, version });

export function incidentRoutes(ctx, service) {
  const router = Router();
  const { requireAuth, requireRole, validate } = ctx.middleware;
  const staff = [requireAuth, requireRole('STAFF')];
  const controller = incidentController(ctx, service);
  router.get('/incidents', staff, validate(filter, 'query'), controller.list);
  router.post('/incidents', staff, auditCorrelation, validate(report, 'body'), controller.record);
  router.post('/incidents/:id/restore', staff, auditCorrelation, validate(param, 'params'), validate(restore, 'body'), controller.restore);
  router.get('/impacts', staff, validate(filter, 'query'), controller.impacts);
  router.post('/impacts/:id/change-room', staff, auditCorrelation, validate(param, 'params'), validate(move, 'body'), controller.move);
  return router;
}
