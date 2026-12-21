import { routes } from './routes.js';

export const name = 'catalog-rooms';
export const dependsOn = ['accounts'];
export const build = ctx => ({ router: routes(ctx) });
