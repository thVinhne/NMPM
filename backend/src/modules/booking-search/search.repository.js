import { availabilityParams, availabilitySlot, roomConflicts } from '../../common/availability.repository.js';

export async function findCandidateRooms(client, { attendeeCount, equipment, campusId, buildingId, floor, ...window }) {
  const { rows } = await client.query(
    `WITH slot AS (${availabilitySlot}),
     required_equipment AS (
       SELECT * FROM jsonb_to_recordset($7::jsonb) AS need("equipmentId" bigint, quantity int)
     ),
     active_rooms AS (
       SELECT r.id, r.code, r.name, r.building_id, r.floor, r.capacity
       FROM room r JOIN building b ON b.id = r.building_id
       WHERE r.status = 'ACTIVE'
         AND ($8::bigint IS NULL OR b.campus_id = $8)
         AND ($9::bigint IS NULL OR r.building_id = $9)
         AND ($10::int IS NULL OR r.floor = $10)
     ),
     capacity_rooms AS (
       SELECT * FROM active_rooms WHERE capacity >= $6
     ),
     equipped_rooms AS (
       SELECT r.* FROM capacity_rooms r
       WHERE NOT EXISTS (
         SELECT 1 FROM required_equipment need
         WHERE NOT EXISTS (
           SELECT 1 FROM room_equipment re
           WHERE re.room_id = r.id AND re.equipment_id = need."equipmentId" AND re.quantity >= need.quantity
         )
       )
     ),
     available_rooms AS (
       SELECT r.id, r.code, r.name, r.building_id AS "buildingId", r.floor, r.capacity,
         CASE WHEN coverage.class_complete AND coverage.exam_complete THEN 'FREE' ELSE 'UNDETERMINED' END AS availability,
         COALESCE((
           SELECT jsonb_agg(jsonb_build_object('equipmentId', e.id, 'name', e.name, 'quantity', re.quantity) ORDER BY e.id)
           FROM room_equipment re JOIN equipment e ON e.id = re.equipment_id
           WHERE re.room_id = r.id
         ), '[]'::jsonb) AS equipment
       FROM equipped_rooms r
       CROSS JOIN slot
       LEFT JOIN schedule_coverage coverage ON coverage.room_id = r.id AND coverage.date = slot.local_date
       WHERE NOT EXISTS (${roomConflicts})
     )
     SELECT EXISTS (SELECT 1 FROM active_rooms) AS "hasActiveRooms",
       EXISTS (SELECT 1 FROM capacity_rooms) AS "hasCapacity",
       EXISTS (SELECT 1 FROM equipped_rooms) AS "hasEquipment",
       COALESCE((SELECT jsonb_agg(a ORDER BY a.capacity, a.code) FROM available_rooms a), '[]'::jsonb) AS rooms`,
    [...availabilityParams(window), attendeeCount, JSON.stringify(equipment), campusId ?? null, buildingId ?? null, floor ?? null],
  );
  return rows[0];
}
