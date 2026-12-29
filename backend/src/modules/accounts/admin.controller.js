import * as accounts from './account.service.js';
import { list } from './account.repository.js';

export function adminController({ clock }) {
  const change = action => async (client, req, log) => {
    const { before, after } = await accounts.changeAccount(client, req.user.id, req.params.id, req.body, action, clock.now());
    await log(action, after.id, before, after);
    return { body: after };
  };

  return {
    async listAccounts(client, req) {
      return { body: { items: await list(client, req.query.query) } };
    },
    async detail(client, req) {
      return { body: await accounts.detail(client, req.params.id) };
    },
    async create(client, req, log) {
      const account = await accounts.createAccount(client, req.body);
      await log('CREATE_ACCOUNT', account.id, null, account);
      return { status: 201, body: account };
    },
    update: change('UPDATE_ACCOUNT'),
    lock: change('LOCK'),
    unlock: change('UNLOCK'),
    resetPassword: change('RESET_PASSWORD'),
  };
}
