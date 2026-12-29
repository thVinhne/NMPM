import { Router } from 'express';
import { auditCorrelation } from '../../common/booking-write.js';
import { requestController } from './request.controller.js';
import { cancellation, historyQuery, requestParams, staffApproval, staffConflictCheck, staffQuery, staffRejection, submission }
  from './schemas.js';
import { staffController } from './staff.controller.js';

export function routes(ctx) {
  const router = Router();
  const { requireAuth, requireRole, validate } = ctx.middleware;
  const applicant = [requireAuth, requireRole('APPLICANT')];
  const request = requestController(ctx);
  const staff = [requireAuth, requireRole('STAFF')];
  const controller = staffController(ctx);
  router.post('/requests', applicant, auditCorrelation, validate(submission, 'body'), request.submit);
  router.get('/requests', applicant, validate(historyQuery, 'query'), request.list);
  router.get('/requests/:id', requireAuth, requireRole('APPLICANT', 'ADMIN'), validate(requestParams, 'params'), request.detail);
  router.post('/requests/:id/cancel', applicant, auditCorrelation, validate(requestParams, 'params'),
    validate(cancellation, 'body'), request.cancel);
  const staffRequest = [...staff, validate(requestParams, 'params')];
  router.get('/staff/requests', staff, validate(staffQuery, 'query'), controller.queue);
  router.get('/staff/requests/:id', staffRequest, controller.detail);
  router.post('/staff/requests/:id/conflict-check', staffRequest, validate(staffConflictCheck, 'body'), controller.conflicts);
  router.post('/staff/requests/:id/approve', staffRequest, auditCorrelation, validate(staffApproval, 'body'), controller.approve);
  router.post('/staff/requests/:id/reject', staffRequest, auditCorrelation, validate(staffRejection, 'body'), controller.reject);
  return router;
}
