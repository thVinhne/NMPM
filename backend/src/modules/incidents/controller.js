import { bookingTransaction } from '../../common/booking-write.js';

export function incidentController({ db, clock }, service) {
  const get = (action) => async (req, res, next) => {
    try {
      res.json(await action(req.user.id, req.query.eventId));
    } catch (error) {
      next(error);
    }
  };
  const write = (status, action, param) => async (req, res, next) => {
    try {
      const input = { ...req.body, ...req.params, staffId: req.user.id };
      if (param) input[param] = req.params.id;
      const result = await bookingTransaction(db, (client) => action(client, input, clock.now(), req.correlationId));
      res.status(status).json(result);
    } catch (error) {
      next(error);
    }
  };

  return {
    list: get(service.getIncidents), impacts: get(service.getImpacts),
    record: write(201, service.recordIncident), restore: write(200, service.restoreRoom, 'incidentId'),
    move: write(200, service.changeRoom, 'requestId'),
  };
}
