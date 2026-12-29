import { randomUUID } from 'node:crypto';
import { AppError, ErrorCodes } from './errors.js';
import { validateBookingWindow } from './time-rules.js';

export function bookingConflict(reason, message) {
  return new AppError(ErrorCodes.CONFLICT, 409, message, { reason });
}

export function assertBookingWindow(booking, now) {
  const { ok, field, code } = validateBookingWindow({ ...booking, now });
  if (!ok) {
    throw new AppError(ErrorCodes.VALIDATION_ERROR, 400, 'Thời gian đặt phòng không hợp lệ', { field, code });
  }
}

export function bookingTransaction(db, action) {
  return db.withTransaction(action).catch((error) => {
    if (error.code === '23P01') throw bookingConflict('ROOM_BUSY', 'Phòng đã có lịch trong khung giờ này');
    throw error;
  });
}

// Nhật ký lưu correlation_id kiểu UUID. Đồng bộ giá trị thay thế với header trả về.
export function auditCorrelation(req, res, next) {
  if (!/^[a-f\d]{8}(-[a-f\d]{4}){3}-[a-f\d]{12}$/i.test(req.correlationId)) {
    req.correlationId = randomUUID();
    res.set('x-correlation-id', req.correlationId);
  }
  next();
}
