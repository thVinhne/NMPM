import { AppError } from '../common/errors.js';
import { findActiveSession } from '../modules/accounts/session.service.js';

const unauthorized = () => new AppError('UNAUTHENTICATED', 401, 'Vui lòng đăng nhập');

export function requireRole(...roles) {
  return (req, res, next) => {
    if (!req.user) return next(unauthorized());
    if (!roles.includes(req.user.role)) return next(new AppError('FORBIDDEN', 403, 'Không đủ quyền'));
    return next();
  };
}

export function createAuth({ db, clock, config }) {
  async function requireAuth(req, res, next) {
    try {
      const session = await findActiveSession(db, req.cookies[config.sessionCookieName], clock.now());
      if (!session) return next(unauthorized());
      req.user = session.account;
      next();
    } catch (error) {
      next(error);
    }
  }
  return { requireAuth, requireRole };
}
