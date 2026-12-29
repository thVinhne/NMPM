import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { AppError } from '../../common/errors.js';
import * as catalog from './catalog.controller.js';
import * as schema from './schemas.js';
import { mountSchedules } from './schedule.controller.js';
import { preview } from './impact.service.js';

export function routes({ middleware, db, audit, clock, services }) {
  const router = Router();
  const { requireAuth, requireRole, validate } = middleware;
  const admin = requireRole('ADMIN');
  const byId = validate(schema.params, 'params');
  const body = shape => validate(shape, 'body');
  const query = shape => validate(shape, 'query');

  const handle = (handler, status) => async (req, res, next) => {
    try {
      if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(req.correlationId)) {
        req.correlationId = randomUUID();
        res.set('x-correlation-id', req.correlationId);
      }
      const result = await db.withTransaction(client => {
        const log = (type, objectId, before, after) => audit.write(client, {
          actorId: req.user.id, objectType: type.toUpperCase(), objectId,
          action: before ? 'UPDATE' : 'CREATE', before, after, correlationId: req.correlationId,
        });
        return handler({ db, client, req, log, clock, impact: services.incidents.impact });
      });
      res.status(status ?? (req.method === 'POST' ? 201 : 200)).json(result);
    } catch (error) {
      if (error.code === '23505') return next(new AppError('CONFLICT', 409, 'Dữ liệu đã tồn tại'));
      if (error.code === '23503' && error.table === 'management_scope') {
        return next(new AppError('CONFLICT', 409, 'Tòa đang có cán bộ phụ trách, hãy đổi phạm vi quản lý trước',
          { reason: 'BUILDING_IN_SCOPE' }));
      }
      if (error.code === '23503') return next(new AppError('NOT_FOUND', 404, 'Không tìm thấy dữ liệu liên kết'));
      next(error);
    }
  };

  for (const [path, table] of [['/campuses', 'campus'], ['/buildings', 'building'], ['/equipment', 'equipment']]) {
    const shape = schema.catalogs[table];
    router.get(path, requireAuth, query(schema.filter), handle(catalog.list(table)));
    router.post(path, requireAuth, admin, body(shape), handle(catalog.write(table)));
    const patch = shape.partial().refine(data => Object.keys(data).length > 0);
    router.patch(path + '/:id', requireAuth, admin, byId, body(patch), handle(catalog.write(table)));
  }
  router.get('/rooms', requireAuth, query(schema.search), handle(catalog.list('room')));
  router.get('/rooms/:id', requireAuth, byId, handle(catalog.detail));
  router.post('/rooms', requireAuth, admin, body(schema.room), handle(catalog.write('room')));
  router.patch('/rooms/:id', requireAuth, admin, byId, body(schema.edit(schema.room)), handle(catalog.write('room')));
  router.post('/impact-preview', requireAuth, admin, body(schema.preview), handle(preview, 200));
  mountSchedules(router, { requireAuth, admin, byId, body, query, handle });
  return router;
}
