import { routes } from './routes.js';

export const name = 'requests';
export const dependsOn = ['accounts', 'notifications', 'booking-search'];

export function build(ctx) {
  return { router: routes(ctx) };
}
