import { routes } from './routes.js';
import { searchRooms } from './search.service.js';

export const name = 'booking-search';
export const dependsOn = ['accounts', 'notifications'];

export function build(ctx) {
  return { router: routes(ctx), services: { search: { searchRooms } } };
}
