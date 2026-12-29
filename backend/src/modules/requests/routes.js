import { Router } from 'express';
import { auditCorrelation } from '../../common/booking-write.js';
import { requestController } from './request.controller.js';
import { cancellation, historyQuery, requestParams, submission } from './schemas.js';

export function routes(ctx) {
  const router = Router();
  const { requireAuth, requireRole, validate } = ctx.middleware;
  const applicant = [requireAuth, requireRole('APPLICANT')];
  const request = requestController(ctx);
  router.post('/requests', applicant, auditCorrelation, validate(submission, 'body'), request.submit);
  router.get('/requests', applicant, validate(historyQuery, 'query'), request.list);
  router.get('/requests/:id', requireAuth, requireRole('APPLICANT', 'ADMIN'), validate(requestParams, 'params'), request.detail);
  router.post('/requests/:id/cancel', applicant, auditCorrelation, validate(requestParams, 'params'),
    validate(cancellation, 'body'), request.cancel);
  return router;
}
