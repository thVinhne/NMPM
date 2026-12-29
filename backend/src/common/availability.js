import { expireRoomHolds, findRoomAvailability } from './availability.repository.js';

export async function checkAvailability(client, criteria, { throwOnReadError = false } = {}) {
  let rows;
  try {
    rows = await findRoomAvailability(client, criteria);
  } catch (error) {
    if (throwOnReadError) throw error;
    console.error({ task: 'availability', error });
    return { result: 'UNDETERMINED', conflicts: [] };
  }
  if (!rows[0]?.hasCoverage) return { result: 'UNDETERMINED', conflicts: [] };

  const conflicts = rows.filter(({ kind }) => kind).map(({ kind, startsAt, endsAt }) => ({
    kind, startsAt, endsAt,
  }));
  return { result: conflicts.length ? 'CONFLICT' : 'NO_CONFLICT', conflicts };
}

export function expireStaleHolds(client, roomIds, now) {
  return expireRoomHolds(client, roomIds, now);
}
