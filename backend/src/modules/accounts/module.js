import { routes } from './routes.js';
import * as session from './session.service.js';

export const name = 'accounts';
export const dependsOn = [];

export function build(ctx) {
  return {
    router: routes(ctx),
    services: {
      session: {
        ...session,
        createSession: (client, id, now) => session.createSession(client, id, now, ctx.config.sessionTtlHours),
      },
    },
  };
}
