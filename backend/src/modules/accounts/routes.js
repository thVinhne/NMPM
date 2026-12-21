import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { AppError } from '../../common/errors.js';
import * as schemas from './schemas.js';
import { authController } from './auth.controller.js';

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
      const result = await ctx.db.withTransaction(client => {
        const log = (action, objectId, before, after) => ctx.audit.write(client, {
          actorId: req.user?.id ?? objectId, objectType: 'ACCOUNT', objectId,
          action, before, after, correlationId: req.correlationId,
        });
        return handler(client, req, log);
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
  return router;
}
