import * as accounts from './account.service.js';
import { cookieOptions, revokeSession } from './session.service.js';

export function authController({ config, clock }) {
  const { sessionCookieName, sessionTtlHours } = config;
  return {
    async register(client, req, log) {
      const user = await accounts.registerAccount(client, req.body);
      await log('REGISTER', user.id, null, user);
      return { status: 201, body: user };
    },
    async login(client, req, log) {
      const { user, session } = await accounts.login(client, req.body, clock.now(), sessionTtlHours);
      await log('LOGIN', user.id);
      return {
        body: user,
        cookie: res => res.cookie(sessionCookieName, session.token, {
          ...cookieOptions(), maxAge: sessionTtlHours * 3600000,
        }),
      };
    },
    async logout(client, req, log) {
      await revokeSession(client, req.user.id, req.cookies[sessionCookieName], clock.now());
      await log('LOGOUT', req.user.id);
      return { status: 204, cookie: res => res.clearCookie(sessionCookieName, cookieOptions()) };
    },
    async me(client, req) {
      return { body: await accounts.profile(client, req.user.id) };
    },
  };
}
