import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { lockRooms, pool, query, withTransaction } from '../../src/config/db.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { runConcurrently } from '../helpers/clock.js';
import {
  createAccount,
  createBaseData,
  createBlock,
  createCoverage,
  createEquipment,
  createRoom,
  createSchedule,
  setRoomEquipment,
} from '../helpers/fixtures.js';

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';

describe('M2 schema: phòng, thiết bị, lịch, sự cố, cấu hình', () => {
  let base;

  beforeAll(async () => {
    await rebuildTestDb();
  });

  beforeEach(async () => {
    await resetDb();
    base = await createBaseData();
  });

  afterAll(async () => {
    await pool.end();
  });

  describe('room', () => {
    it('chặn capacity = 0', async () => {
      await expect(
        createRoom({ buildingId: base.buildingIds.D, capacity: 0 }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('chặn OUT_OF_SERVICE thiếu hoặc rỗng out_of_service_reason', async () => {
      await expect(
        query(
          `INSERT INTO room (building_id, code, name, floor, capacity, status)
           VALUES ($1, 'X1', 'X1', 1, 10, 'OUT_OF_SERVICE')`,
          [base.buildingIds.D],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        query(
          `INSERT INTO room (building_id, code, name, floor, capacity, status, out_of_service_reason)
           VALUES ($1, 'X2', 'X2', 1, 10, 'OUT_OF_SERVICE', '   ')`,
          [base.buildingIds.D],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('cho phép OUT_OF_SERVICE có lý do và tầng âm', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D, status: 'OUT_OF_SERVICE', floor: -1 });
      expect(room.id).toBeTruthy();
    });

    it('chặn code trùng', async () => {
      await createRoom({ code: 'D101', buildingId: base.buildingIds.D });
      await expect(
        createRoom({ code: 'D101', buildingId: base.buildingIds.E }),
      ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    });

    it('status mặc định ACTIVE, version mặc định 1', async () => {
      const { id } = await createRoom({ buildingId: base.buildingIds.D });
      const { rows } = await query('SELECT status, version FROM room WHERE id = $1', [id]);
      expect(rows[0]).toEqual({ status: 'ACTIVE', version: 1 });
    });
  });

  describe('room_equipment', () => {
    it('chặn quantity = 0', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      const eq = await createEquipment();
      await expect(
        setRoomEquipment(room.id, [{ equipmentId: eq.id, quantity: 0 }]),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('khóa chính (room_id, equipment_id) chặn dòng trùng', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      const eq = await createEquipment();
      await setRoomEquipment(room.id, [{ equipmentId: eq.id, quantity: 2 }]);
      await expect(
        query('INSERT INTO room_equipment (room_id, equipment_id, quantity) VALUES ($1, $2, 3)', [
          room.id,
          eq.id,
        ]),
      ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    });

    it('equipment.name duy nhất, active mặc định true', async () => {
      const { id } = await createEquipment('Máy chiếu');
      await expect(createEquipment('Máy chiếu')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
      const { rows } = await query('SELECT active FROM equipment WHERE id = $1', [id]);
      expect(rows[0].active).toBe(true);
    });
  });

  describe('day_part', () => {
    it('chặn end_time không sau start_time và mã ngoài MORNING|AFTERNOON', async () => {
      await expect(
        query("INSERT INTO day_part (code, start_time, end_time) VALUES ('EVENING', '18:00', '20:00')"),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await resetDb();
      await expect(
        query("INSERT INTO day_part (code, start_time, end_time) VALUES ('MORNING', '11:50', '07:30')"),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });
  });

  describe('schedule_coverage', () => {
    it('cờ mặc định false và createCoverage ghi đè được', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      await query("INSERT INTO schedule_coverage (room_id, date) VALUES ($1, '2026-12-28')", [room.id]);
      const { rows } = await query('SELECT class_complete, exam_complete FROM schedule_coverage');
      expect(rows[0]).toEqual({ class_complete: false, exam_complete: false });
      await createCoverage(room.id, '2026-12-28', { classComplete: true, examComplete: false });
      const after = await query('SELECT class_complete, exam_complete FROM schedule_coverage');
      expect(after.rows).toEqual([{ class_complete: true, exam_complete: false }]);
    });
  });

  describe('class_exam_schedule', () => {
    it('chặn ends_at <= starts_at', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      await expect(
        createSchedule({
          roomId: room.id,
          startsAt: '2026-12-28T02:00:00Z',
          endsAt: '2026-12-28T02:00:00Z',
        }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        createSchedule({
          roomId: room.id,
          startsAt: '2026-12-28T03:00:00Z',
          endsAt: '2026-12-28T02:00:00Z',
        }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('chặn starts_at hoặc ends_at có giây khác 0', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      await expect(
        createSchedule({
          roomId: room.id,
          startsAt: '2026-12-28T02:00:30Z',
          endsAt: '2026-12-28T04:00:00Z',
        }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        createSchedule({
          roomId: room.id,
          startsAt: '2026-12-28T02:00:00Z',
          endsAt: '2026-12-28T04:00:15Z',
        }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('chặn lịch bắc qua nửa đêm giờ địa phương', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      // 16:00Z = 23:00 ICT ngày 28, 18:00Z = 01:00 ICT ngày 29
      await expect(
        createSchedule({
          roomId: room.id,
          startsAt: '2026-12-28T16:00:00Z',
          endsAt: '2026-12-28T18:00:00Z',
        }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('chặn kind ngoài CLASS|EXAM; cho phép lịch hợp lệ không cần mốc 30 phút', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      await expect(
        createSchedule({
          roomId: room.id,
          kind: 'OTHER',
          startsAt: '2026-12-28T02:00:00Z',
          endsAt: '2026-12-28T04:00:00Z',
        }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      const ok = await createSchedule({
        roomId: room.id,
        kind: 'EXAM',
        startsAt: '2026-12-28T02:10:00Z',
        endsAt: '2026-12-28T03:45:00Z',
      });
      expect(ok.id).toBeTruthy();
    });

    it('có chỉ mục một phần theo active', async () => {
      const { rows } = await query(
        "SELECT indexdef FROM pg_indexes WHERE tablename = 'class_exam_schedule' AND indexdef ILIKE '%WHERE active%'",
      );
      expect(rows).toHaveLength(1);
    });
  });

  describe('incident', () => {
    async function insertIncident(roomId, overrides = {}) {
      const staff = overrides.reporterId ? { id: overrides.reporterId } : await createAccount({ role: 'STAFF' });
      const { rows } = await query(
        `INSERT INTO incident (room_id, reporter_id, description, status, resolved_at)
         VALUES ($1, $2, $3, $4, $5) RETURNING id`,
        [
          roomId,
          staff.id,
          overrides.description ?? 'Hỏng máy chiếu',
          overrides.status ?? 'UNRESOLVED',
          overrides.resolvedAt ?? null,
        ],
      );
      return rows[0];
    }

    it('chặn mô tả rỗng, RESOLVED thiếu resolved_at', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      await expect(insertIncident(room.id, { description: '  ' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      await expect(insertIncident(room.id, { status: 'RESOLVED' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      const ok = await insertIncident(room.id, { status: 'RESOLVED', resolvedAt: '2026-12-28T01:00:00Z' });
      expect(ok.id).toBeTruthy();
    });
  });

  describe('room_block', () => {
    it('chặn ends_at <= starts_at và block_type ngoài enum', async () => {
      const room = await createRoom({ buildingId: base.buildingIds.D });
      await expect(
        createBlock({
          roomId: room.id,
          startsAt: '2026-12-28T04:00:00Z',
          endsAt: '2026-12-28T02:00:00Z',
        }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        createBlock({
          roomId: room.id,
          blockType: 'X',
          startsAt: '2026-12-28T02:00:00Z',
          endsAt: '2026-12-28T04:00:00Z',
        }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('từ chối incident_id trỏ sự cố của phòng khác, chấp nhận cùng phòng', async () => {
      const roomA = await createRoom({ buildingId: base.buildingIds.D });
      const roomB = await createRoom({ buildingId: base.buildingIds.D });
      const staff = await createAccount({ role: 'STAFF' });
      const { rows } = await query(
        `INSERT INTO incident (room_id, reporter_id, description) VALUES ($1, $2, 'Sự cố A') RETURNING id`,
        [roomA.id, staff.id],
      );
      const incidentId = rows[0].id;
      const insertBlock = (roomId) =>
        query(
          `INSERT INTO room_block (room_id, incident_id, block_type, reason, starts_at, ends_at)
           VALUES ($1, $2, 'INCIDENT', 'Sự cố', '2026-12-28T02:00:00Z', '2026-12-28T04:00:00Z')`,
          [roomId, incidentId],
        );
      await expect(insertBlock(roomB.id)).rejects.toThrow(/incident/);
      await expect(insertBlock(roomA.id)).resolves.toBeTruthy();
    });

    it('trigger cũng chặn UPDATE đổi incident_id sang sự cố phòng khác', async () => {
      const roomA = await createRoom({ buildingId: base.buildingIds.D });
      const roomB = await createRoom({ buildingId: base.buildingIds.D });
      const staff = await createAccount({ role: 'STAFF' });
      const incidentB = (
        await query(
          `INSERT INTO incident (room_id, reporter_id, description) VALUES ($1, $2, 'Sự cố B') RETURNING id`,
          [roomB.id, staff.id],
        )
      ).rows[0].id;
      const block = await createBlock({
        roomId: roomA.id,
        startsAt: '2026-12-28T02:00:00Z',
        endsAt: '2026-12-28T04:00:00Z',
      });
      await expect(
        query('UPDATE room_block SET incident_id = $1 WHERE id = $2', [incidentB, block.id]),
      ).rejects.toThrow(/incident/);
    });
  });

  describe('app_config', () => {
    it('chặn key khác HOLD_MINUTES', async () => {
      await expect(
        query("INSERT INTO app_config (key, value_minutes, updated_by) VALUES ('OTHER', 5, $1)", [
          base.adminId,
        ]),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('chặn value_minutes = 0', async () => {
      await expect(
        query('UPDATE app_config SET value_minutes = 0 WHERE key = $1', ['HOLD_MINUTES']),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('createBaseData tạo đúng một dòng HOLD_MINUTES = 15, version 1', async () => {
      const { rows } = await query('SELECT key, value_minutes, version FROM app_config');
      expect(rows).toEqual([{ key: 'HOLD_MINUTES', value_minutes: 15, version: 1 }]);
    });
  });

  describe('lockRooms', () => {
    it('hai giao dịch khóa [2,1] và [1,2] cùng lúc đều hoàn tất, không deadlock', async () => {
      const r1 = await createRoom({ buildingId: base.buildingIds.D });
      const r2 = await createRoom({ buildingId: base.buildingIds.D });
      expect([r1.id, r2.id].map(Number)).toEqual([1, 2]);
      const run = (ids) => () =>
        withTransaction(async (client) => {
          await lockRooms(client, ids);
          await client.query('SELECT pg_sleep(0.2)');
          return 'ok';
        });
      const results = await runConcurrently([run([r2.id, r1.id]), run([r1.id, r2.id])]);
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled']);
    });
  });
});
