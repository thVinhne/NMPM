import { findCandidateRooms } from './search.repository.js';

export async function searchRooms(client, criteria) {
  const { rooms, hasActiveRooms, hasCapacity, hasEquipment } = await findCandidateRooms(client, criteria);
  if (rooms.length) return { rooms };
  if (!hasActiveRooms) return { rooms, emptyReason: 'NONE_ACTIVE' };
  if (!hasCapacity) return { rooms, emptyReason: 'NO_CAPACITY' };
  if (!hasEquipment) return { rooms, emptyReason: 'NO_EQUIPMENT' };
  return { rooms, emptyReason: 'ALL_BUSY' };
}
