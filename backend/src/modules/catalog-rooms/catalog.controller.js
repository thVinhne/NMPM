import * as repo from './room.repository.js';
import { required, save } from './room.service.js';

export const list = table => async ({ client, req }) => ({
  items: await repo.list(client, table, req.query),
});

export const detail = async ({ client, req }) => required(await repo.get(client, 'room', req.params.id));
export const write = table => ctx => save(ctx, table, ctx.req.params.id, ctx.req.body);
