import { bookingTransaction } from '../../common/booking-write.js';
import { requestService } from './request.service.js';

export function requestController(ctx) {
  const { db, clock } = ctx;
  const { submitRequest } = requestService(ctx);
  return {
    submit: handle(async (req, res) => {
      const result = await bookingTransaction(db, (client) => submitRequest(
        client, { ...req.body, applicantId: req.user.id }, clock.now(), req.correlationId,
      ));
      if (result.error) throw result.error;
      return res.status(result.replay ? 200 : 201).json(result.request);
    }),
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
