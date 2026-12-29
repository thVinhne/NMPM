import * as outbox from './outbox.js';
import { processDueEmails } from './email.service.js';
import { createSmtpAdapter } from './adapter.js';
import { routes } from './routes.js';

export const name = 'notifications';
export const dependsOn = [];

export function createServices({ db, config, clock }) {
  const adapter = createSmtpAdapter(config.smtp);
  return {
    outbox,
    processDueEmails: options => processDueEmails({ db, clock, adapter, ...options }),
  };
}

export function build(ctx) {
  return { router: routes(ctx), services: createServices(ctx) };
}
