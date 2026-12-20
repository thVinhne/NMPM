import { ZodError } from 'zod';
import { AppError, ErrorCodes } from '../common/errors.js';
import { zodFields } from './validate.js';

function body(req, code, message, details) {
  const error = { code, message, correlationId: req.correlationId };
  if (details !== undefined) error.details = details;
  return { error };
}

export function notFoundHandler(req, res) {
  res.status(404).json(body(req, ErrorCodes.NOT_FOUND, 'Không tìm thấy đường dẫn'));
}

export function createErrorHandler({ logger = console } = {}) {
  // Express nhận diện error handler qua đúng 4 tham số.
  // eslint-disable-next-line no-unused-vars
  return (err, req, res, next) => {
    if (err instanceof AppError) {
      return res.status(err.status).json(body(req, err.code, err.message, err.details));
    }
    if (err instanceof ZodError) {
      return res
        .status(400)
        .json(
          body(req, ErrorCodes.VALIDATION_ERROR, 'Dữ liệu không hợp lệ', {
            fields: zodFields(err),
          }),
        );
    }
    if (err?.type === 'entity.parse.failed') {
      return res
        .status(400)
        .json(body(req, ErrorCodes.VALIDATION_ERROR, 'Nội dung JSON không hợp lệ'));
    }
    // Lỗi lạ: ghi log đầy đủ (kèm stack) nhưng không trả chi tiết cho client.
    logger.error({
      correlationId: req.correlationId,
      method: req.method,
      path: req.originalUrl,
      err: { message: err?.message, stack: err?.stack },
    });
    return res
      .status(500)
      .json(body(req, ErrorCodes.INTERNAL_ERROR, 'Đã xảy ra lỗi hệ thống'));
  };
}
