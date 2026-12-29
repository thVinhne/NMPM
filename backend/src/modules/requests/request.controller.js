import { bookingTransaction } from '../../common/booking-write.js';
import { cancelService } from './cancel.service.js';
import { getHistory, listHistory, requestOwnerId } from './history.service.js';
import { requestService } from './request.service.js';

export function requestController(ctx) {
  const { db, clock } = ctx;
  const { submitRequest } = requestService(ctx);
  const cancelRequest = cancelService(ctx);
  return {
    submit: handle(async (req, res) => {
      const result = await bookingTransaction(db, (client) => submitRequest(
        client, { ...req.body, applicantId: req.user.id }, clock.now(), req.correlationId,
      ));
      if (result.error) throw result.error;
      return res.status(result.replay ? 200 : 201).json(result.request);
    }),
    list: handle(async (req, res) => res.json(await listHistory(db, req.user.id, req.query))),
    detail: handle(async (req, res) => {
      const viewerId = req.user.role === 'ADMIN' ? await requestOwnerId(db, req.params.id) : req.user.id;
      return res.json(await db.withTransaction((client) => getHistory(client, viewerId, req.params.id)));
    }),
    cancel: handle(async (req, res) => res.json(await bookingTransaction(db, (client) => cancelRequest(
      client, { ...req.body, applicantId: req.user.id, requestId: req.params.id }, clock.now(), req.correlationId,
    )))),
  };
}

function handle(action) {
  return async (req, res, next) => {
    try {
      return await action(req, res);
    } catch (error) {
      return next(error);
    }
  };
}
