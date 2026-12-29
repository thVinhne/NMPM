import * as accounts from './account.service.js';
import { cookieOptions, revokeSession } from './session.service.js';

// `prepare` chạy trước khi mở giao dịch; kết quả được đưa vào handler.
const prepared = (prepare, handler) => Object.assign(handler, { prepare });

export function authController({ config, clock, db }) {
  const { sessionCookieName, sessionTtlHours, cookieSecure } = config;
  return {
    register: prepared(req => accounts.hashPassword(req.body.password), async (client, req, log, hash) => {
      const user = await accounts.registerAccount(client, req.body, hash);
      await log('REGISTER', user.id, null, user);
      return { status: 201, body: user };
    }),
    login: prepared(req => accounts.verifyPassword(db, req.body), async (client, req, log, hash) => {
      const { user, session } = await accounts.login(client, req.body, hash, clock.now(), sessionTtlHours);
      await log('LOGIN', user.id);
      return {
        body: user,
        cookie: res => res.cookie(sessionCookieName, session.token, {
          ...cookieOptions(cookieSecure), maxAge: sessionTtlHours * 3600000,
        }),
      };
    }),
    async logout(client, req, log) {
      await revokeSession(client, req.user.id, req.cookies[sessionCookieName], clock.now());
      await log('LOGOUT', req.user.id);
      return { status: 204, cookie: res => res.clearCookie(sessionCookieName, cookieOptions(cookieSecure)) };
    },
    async me(client, req) {
      return { body: await accounts.profile(client, req.user.id) };
    },
  };
}
