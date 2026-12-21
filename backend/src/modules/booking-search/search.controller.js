import { AppError, ErrorCodes } from '../../common/errors.js';
import { validateBookingWindow } from '../../common/time-rules.js';
import { searchRooms } from './search.service.js';

export function searchController({ db, clock }) {
  return async (req, res, next) => {
    try {
      const { dayPartCode, ...criteria } = req.body;
      const now = clock.now();
      const { ok, field, code } = validateBookingWindow({ dayPartCode, ...criteria, now });
      if (!ok) {
        throw new AppError(ErrorCodes.VALIDATION_ERROR, 400, 'Thời gian đặt phòng không hợp lệ', { field, code });
      }
      res.json(await searchRooms(db, { ...criteria, now }));
    } catch (error) {
      next(error);
    }
  };
}
