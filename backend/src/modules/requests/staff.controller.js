import { bookingTransaction } from '../../common/booking-write.js';
import { approvalService } from './approval.service.js';

export function staffController(ctx) {
  const { db, clock } = ctx;
  const service = approvalService(ctx);
  return {
    queue: handle(async (req) => service.getQueue(req.user.id, req.query)),
    detail: handle(async (req) => db.withTransaction((client) => service.getDetail(client, req.user.id, req.params.id))),
    conflicts: handle(async (req) => service.conflictCheck(db,
      { requestId: req.params.id, staffId: req.user.id, roomId: req.body.roomId }, clock.now())),
    approve: write(service.approveRequest),
    reject: write(service.rejectRequest),
  };

  function write(action) {
    return handle((req) => bookingTransaction(db, (client) => action(client,
      { ...req.body, requestId: req.params.id, staffId: req.user.id }, clock.now(), req.correlationId)));
  }
}

function handle(read) {
  return async (req, res, next) => {
    try {
      res.json(await read(req));
    } catch (error) {
      next(error);
    }
  };
}
