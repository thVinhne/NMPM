import { randomUUID } from 'node:crypto';

const MAX_LENGTH = 100;

/** Gắn correlationId cho mỗi yêu cầu (lấy từ header x-correlation-id nếu hợp lệ) và trả lại trong header. */
export function requestContext(req, res, next) {
  const incoming = req.get('x-correlation-id');
  const correlationId =
    incoming && incoming.length <= MAX_LENGTH && /^[\w.:-]+$/.test(incoming)
      ? incoming
      : randomUUID();
  req.correlationId = correlationId;
  res.setHeader('x-correlation-id', correlationId);
  next();
}
