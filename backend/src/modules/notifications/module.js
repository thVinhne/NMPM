import * as outbox from './outbox.js';
import { processDueEmails } from './email.service.js';
import { createSmtpAdapter } from './adapter.js';

export const name = 'notifications';
export const dependsOn = [];

export function build({ db, config, clock }) {
  const adapter = createSmtpAdapter(config.smtp);
  return {
    services: {
      outbox,
      processDueEmails: options => processDueEmails({ db, clock, adapter, ...options }),
    },
  };
}
