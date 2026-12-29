import { AppError, ErrorCodes } from '../../common/errors.js';
import { validateBookingWindow } from '../../common/time-rules.js';
import { searchRooms } from './search.service.js';

export function searchController({ db, clock, logger = console }) {
  return async (req, res, next) => {
    try {
      const { dayPartCode, ...criteria } = req.body;
      const now = clock.now();
      const { ok, field, code } = validateBookingWindow({ dayPartCode, ...criteria, now });
      if (!ok) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, 400, 'Thời gian đặt phòng không hợp lệ', { field, code });
      }
      const result = await searchRooms(db, { ...criteria, now }).catch((err) => {
        logger.error({ correlationId: req.correlationId, method: req.method, path: req.originalUrl, err });
        throw new AppError(ErrorCodes.UNDETERMINED, 422, 'Chưa xác định được lịch phòng. Vui lòng thử lại.');
      });
      res.json(result);
    } catch (error) {
      next(error);
    }
  };
}
