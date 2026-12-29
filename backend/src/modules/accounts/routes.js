import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { AppError } from '../../common/errors.js';
import * as schemas from './schemas.js';
import { authController } from './auth.controller.js';
import { adminController } from './admin.controller.js';

export function routes(ctx) {
  const router = Router();
  const { requireAuth, validate } = ctx.middleware;
  const auth = authController(ctx);
  const body = schema => validate(schema, 'body');

  const handle = handler => async (req, res, next) => {
    try {
      // audit_log uses UUIDs, while requestContext also accepts arbitrary tracing labels.
      if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(req.correlationId)) {
        req.correlationId = randomUUID();
        res.set('x-correlation-id', req.correlationId);
      }
      const ready = await handler.prepare?.(req);
      const result = await ctx.db.withTransaction(client => {
        const log = (action, objectId, before, after) => ctx.audit.write(client, {
          actorId: req.user?.id ?? objectId, objectType: 'ACCOUNT', objectId,
          action, before, after, correlationId: req.correlationId,
        });
        return handler(client, req, log, ready);
      });
      result.cookie?.(res);
      res.status(result.status ?? 200).send(result.body);
    } catch (error) {
      if (error.code === '23505' && error.constraint === 'account_email_lower_key') {
        return next(new AppError('CONFLICT', 409, 'Email đã được sử dụng'));
      }
      next(error);
    }
  };

  router.post('/auth/register', body(schemas.register), handle(auth.register));
  router.post('/auth/login', body(schemas.login), handle(auth.login));
  router.post('/auth/logout', requireAuth, handle(auth.logout));
  router.get('/auth/me', requireAuth, handle(auth.me));

  const admin = adminController(ctx);
  const byId = validate(schemas.params, 'params');
  router.use('/accounts', requireAuth, ctx.middleware.requireRole('ADMIN'));
  router.get('/accounts', validate(schemas.search, 'query'), handle(admin.listAccounts));
  router.post('/accounts', body(schemas.create), handle(admin.create));
  router.get('/accounts/:id', byId, handle(admin.detail));
  router.patch('/accounts/:id', byId, body(schemas.update), handle(admin.update));
  router.post('/accounts/:id/lock', byId, body(schemas.changeStatus), handle(admin.lock));
  router.post('/accounts/:id/unlock', byId, body(schemas.changeStatus), handle(admin.unlock));
  router.post('/accounts/:id/reset-password', byId, body(schemas.resetPassword), handle(admin.resetPassword));
  return router;
}
