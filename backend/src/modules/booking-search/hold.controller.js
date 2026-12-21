import { bookingTransaction } from '../../common/booking-write.js';
import { holdService } from './hold.service.js';

export function holdController(ctx) {
  const { db, clock } = ctx;
  const service = holdService(ctx);
  return {
    create: write(201, (client, req, now) => service.createHold(
      client, { ...req.body, applicantId: req.user.id }, now, req.correlationId,
    )),
    update: write(200, (client, req, now) => service.updateHold(
      client, req.params.id, req.user.id, req.body, now, req.correlationId,
    )),
    release: write(204, (client, req, now) => service.releaseHold(
      client, req.params.id, req.user.id, now, req.correlationId,
    )),
  };

  function write(status, action) {
    return async (req, res, next) => {
      try {
        const result = await bookingTransaction(db, (client) => action(client, req, clock.now()));
        if (status === 204) return res.sendStatus(204);
        return res.status(status).json(result);
      } catch (error) {
        return next(error);
      }
    };
  }
}
