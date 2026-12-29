import { expireAllHolds } from '../../common/availability.repository.js';

export const name = 'hold-expiry';

export function expireHolds(client, now) {
  return expireAllHolds(client, now);
}

export async function run({ db, clock }) {
  await expireHolds(db, clock.now());
}
