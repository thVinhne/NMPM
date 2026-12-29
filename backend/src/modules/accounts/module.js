import { routes } from './routes.js';
import * as session from './session.service.js';
import * as scope from './scope.service.js';

export const name = 'accounts';
export const dependsOn = [];

export function build(ctx) {
  return {
    router: routes(ctx),
    services: {
      scope,
      session: {
        ...session,
        createSession: (client, id, now) => session.createSession(client, id, now, ctx.config.sessionTtlHours),
      },
    },
  };
}
