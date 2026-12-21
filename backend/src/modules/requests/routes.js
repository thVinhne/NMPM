import { Router } from 'express';
import { auditCorrelation } from '../../common/booking-write.js';
import { requestController } from './request.controller.js';
import { submission } from './schemas.js';

export function routes(ctx) {
  const router = Router();
  const { requireAuth, requireRole, validate } = ctx.middleware;
  const applicant = [requireAuth, requireRole('APPLICANT')];
  const request = requestController(ctx);
  router.post('/requests', applicant, auditCorrelation, validate(submission, 'body'), request.submit);
  return router;
}
