import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, query, withTransaction } from '../../src/config/db.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { runConcurrently } from '../helpers/clock.js';
import {
  createAccount,
  createBaseData,
  createEquipment,
  createHold,
  createRequest,
  createRoom,
} from '../helpers/fixtures.js';

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';
const EXCLUSION_VIOLATION = '23P01';

// Ngày 2026-12-28 giờ Việt Nam (UTC+7): 08:00 = 01:00Z.
const T = {
  '08:00': '2026-12-28T01:00:00Z',
  '10:00': '2026-12-28T03:00:00Z',
  '10:30': '2026-12-28T03:30:00Z',
  '11:30': '2026-12-28T04:30:00Z',
  '13:00': '2026-12-28T06:00:00Z',
  '14:00': '2026-12-28T07:00:00Z',
};
const FUTURE = '2099-01-01T00:00:00Z';

describe('M3 schema: hồ sơ, lượt đặt, chống trùng lịch', () => {
  let base;
  let applicant;
  let room;

  beforeAll(async () => {
    await rebuildTestDb();
  });

  beforeEach(async () => {
    await resetDb();
    base = await createBaseData();
    applicant = await createAccount({ role: 'APPLICANT' });
    room = await createRoom({ buildingId: base.buildingIds.D });
  });

  afterAll(async () => {
    await pool.end();
  });

  const hold = (overrides = {}) =>
    createHold({
      roomId: room.id,
      applicantId: applicant.id,
      startsAt: T['08:00'],
      endsAt: T['10:00'],
      holdExpiresAt: FUTURE,
      ...overrides,
    });

  /** Chèn thẳng một dòng room_booking với trạng thái tùy ý (kể cả đã hết hiệu lực). */
  const insertBooking = (overrides = {}, client) => {
    const r = {
      roomId: room.id,
      status: 'EXPIRED',
      startsAt: T['08:00'],
      endsAt: T['10:00'],
      holdExpiresAt: FUTURE,
      requestId: null,
      ...overrides,
    };
    return query(
      `INSERT INTO room_booking
         (room_id, applicant_id, request_id, day_part_code, attendee_count, starts_at, ends_at, status, hold_expires_at)
       VALUES ($1, $2, $3, 'MORNING', 30, $4, $5, $6, $7) RETURNING id`,
      [r.roomId, applicant.id, r.requestId, r.startsAt, r.endsAt, r.status, r.holdExpiresAt],
      client,
    );
  };

  /** Chèn thẳng một booking_request với giá trị ghi đè. */
  const insertRequest = (overrides = {}) => {
    const r = {
      code: 'HS-2026-12-00001',
      operationId: '11111111-1111-1111-1111-111111111111',
      status: 'PENDING',
      rejectType: null,
      rejectReason: null,
      startsAt: T['08:00'],
      endsAt: T['10:00'],
      dayPart: 'MORNING',
      ...overrides,
    };
    return query(
      `INSERT INTO booking_request
         (code, operation_id, request_fingerprint, applicant_id, initial_room_id, current_room_id,
          unit_name, activity_name, purpose, attendee_count, day_part_code, starts_at, ends_at,
          status, reject_reason_type, reject_reason)
       VALUES ($1, $2, 'fp', $3, $4, $4, 'Đơn vị', 'Hoạt động', 'Mục đích', 30, $5, $6, $7, $8, $9, $10)
       RETURNING id`,
      [
        r.code,
        r.operationId,
        applicant.id,
        room.id,
        r.dayPart,
        r.startsAt,
        r.endsAt,
        r.status,
        r.rejectType,
        r.rejectReason,
      ],
    );
  };

  describe('EXCLUDE chống trùng lịch', () => {
    it('hai TEMP_HOLD chạm biên (08:00–10:00 và 10:00–11:30) vi phạm EXCLUDE', async () => {
      await hold();
      await expect(hold({ startsAt: T['10:00'], endsAt: T['11:30'] })).rejects.toMatchObject({
        code: EXCLUSION_VIOLATION,
      });
    });

    it('08:00–10:00 và 10:30–11:30 thì được; phòng khác cùng giờ cũng được', async () => {
      await hold();
      await expect(hold({ startsAt: T['10:30'], endsAt: T['11:30'] })).resolves.toBeTruthy();
      const other = await createRoom({ buildingId: base.buildingIds.D });
      await expect(hold({ roomId: other.id })).resolves.toBeTruthy();
    });

    it.each(['EXPIRED', 'INVALIDATED', 'RELEASED'])(
      'lượt %s chồng lấn lượt đang hiệu lực vẫn được chèn',
      async (status) => {
        await hold();
        await expect(insertBooking({ status })).resolves.toBeTruthy();
      },
    );

    it('hai transaction đồng thời chèn hai lượt chồng lấn → đúng một thành công', async () => {
      const attempt = () =>
        withTransaction(async (client) => {
          await insertBooking({ status: 'TEMP_HOLD' }, client);
          await client.query('SELECT pg_sleep(0.2)');
        });
      const results = await runConcurrently([attempt, attempt]);
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      const failed = results.find((r) => r.status === 'rejected');
      expect(failed.reason.code).toBe(EXCLUSION_VIOLATION);
    });
  });

  describe('room_booking: ràng buộc liên hệ trạng thái', () => {
    it('TEMP_HOLD thiếu hold_expires_at hoặc đã có request_id bị CHECK chặn', async () => {
      await expect(hold({ holdExpiresAt: null })).rejects.toMatchObject({ code: CHECK_VIOLATION });
      const { rows } = await insertRequest();
      await expect(
        insertBooking({ status: 'TEMP_HOLD', requestId: rows[0].id }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('APPROVED và REQUEST_HOLD với request_id null bị chặn', async () => {
      await expect(insertBooking({ status: 'APPROVED' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      await expect(insertBooking({ status: 'REQUEST_HOLD' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
    });

    it('lượt hết hiệu lực giữ nguyên hold_expires_at cũ', async () => {
      const { rows } = await insertBooking({ status: 'EXPIRED' });
      const r = await query('SELECT hold_expires_at FROM room_booking WHERE id = $1', [rows[0].id]);
      expect(r.rows[0].hold_expires_at).not.toBeNull();
    });

    it('hồ sơ có hai lượt còn hiệu lực (REQUEST_HOLD/APPROVED) bị UNIQUE chặn', async () => {
      const { requestId } = await createRequest({
        applicantId: applicant.id,
        roomId: room.id,
        startsAt: T['08:00'],
        endsAt: T['10:00'],
      });
      await expect(
        insertBooking({
          status: 'APPROVED',
          requestId,
          startsAt: T['10:30'],
          endsAt: T['11:30'],
        }),
      ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    });

    it('giờ không phải phút 00/30, giây khác 0, ngắn hơn 1 giờ hoặc ngoài buổi bị chặn', async () => {
      await expect(
        hold({ startsAt: '2026-12-28T01:15:00Z', endsAt: T['10:00'] }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        hold({ startsAt: '2026-12-28T01:00:10Z', endsAt: T['10:00'] }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(hold({ startsAt: T['10:00'], endsAt: T['10:30'] })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      // 12:00–13:00 giờ địa phương: nằm giữa hai buổi
      await expect(
        hold({ startsAt: '2026-12-28T05:00:00Z', endsAt: T['13:00'] }),
      ).rejects.toThrow(/day_part|buổi/i);
      // bắc qua hai buổi 11:30–13:00 (khai buổi sáng)
      await expect(
        hold({ startsAt: T['11:30'], endsAt: T['13:00'], dayPartCode: 'MORNING' }),
      ).rejects.toThrow(/day_part|buổi/i);
    });

    it('buổi chiều hợp lệ 13:00–14:00', async () => {
      await expect(hold({ startsAt: T['13:00'], endsAt: T['14:00'] })).resolves.toBeTruthy();
    });
  });

  describe('trigger khớp lượt đặt với hồ sơ (kiểm tra lúc commit)', () => {
    const create = () =>
      createRequest({
        applicantId: applicant.id,
        roomId: room.id,
        startsAt: T['08:00'],
        endsAt: T['10:00'],
      });

    it('createRequest hợp lệ commit thành công, PENDING → REQUEST_HOLD, APPROVED → APPROVED', async () => {
      const pending = await create();
      const approvedRoom = await createRoom({ buildingId: base.buildingIds.E });
      const approved = await createRequest({
        applicantId: applicant.id,
        roomId: approvedRoom.id,
        startsAt: T['08:00'],
        endsAt: T['10:00'],
        status: 'APPROVED',
      });
      const { rows } = await query(
        'SELECT id, status FROM room_booking WHERE id = ANY($1) ORDER BY id',
        [[pending.bookingId, approved.bookingId]],
      );
      expect(rows.map((r) => r.status)).toEqual(['REQUEST_HOLD', 'APPROVED']);
    });

    it('lượt có attendee_count khác hồ sơ → commit bị từ chối', async () => {
      const { bookingId } = await create();
      await expect(
        withTransaction((client) =>
          query('UPDATE room_booking SET attendee_count = 99 WHERE id = $1', [bookingId], client),
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('lượt có room_id khác hồ sơ → commit bị từ chối', async () => {
      const { bookingId } = await create();
      const other = await createRoom({ buildingId: base.buildingIds.D });
      await expect(
        withTransaction((client) =>
          query('UPDATE room_booking SET room_id = $1 WHERE id = $2', [other.id, bookingId], client),
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('đổi phòng: cập nhật cả room_booking.room_id và current_room_id trong một giao dịch → thành công', async () => {
      const { bookingId, requestId } = await create();
      const other = await createRoom({ buildingId: base.buildingIds.D });
      await withTransaction(async (client) => {
        await query('UPDATE room_booking SET room_id = $1 WHERE id = $2', [other.id, bookingId], client);
        await query(
          'UPDATE booking_request SET current_room_id = $1 WHERE id = $2',
          [other.id, requestId],
          client,
        );
      });
      const { rows } = await query(
        'SELECT b.room_id AS b_room, r.current_room_id, r.initial_room_id FROM room_booking b JOIN booking_request r ON r.id = b.request_id WHERE b.id = $1',
        [bookingId],
      );
      expect(rows[0].b_room).toBe(other.id);
      expect(rows[0].current_room_id).toBe(other.id);
      expect(rows[0].initial_room_id).toBe(room.id);
    });

    it('đổi phòng chỉ cập nhật booking_request.current_room_id → commit bị từ chối', async () => {
      const { requestId } = await create();
      const other = await createRoom({ buildingId: base.buildingIds.D });
      await expect(
        withTransaction((client) =>
          query('UPDATE booking_request SET current_room_id = $1 WHERE id = $2', [other.id, requestId], client),
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('hồ sơ đã hủy/từ chối (lượt RELEASED) không bị trigger ràng buộc', async () => {
      const { requestId } = await createRequest({
        applicantId: applicant.id,
        roomId: room.id,
        startsAt: T['08:00'],
        endsAt: T['10:00'],
        status: 'CANCELLED',
      });
      const other = await createRoom({ buildingId: base.buildingIds.D });
      await expect(
        query('UPDATE booking_request SET current_room_id = $1 WHERE id = $2', [other.id, requestId]),
      ).resolves.toBeTruthy();
    });
  });

  describe('booking_request', () => {
    it('chặn code và operation_id trùng', async () => {
      await insertRequest();
      await expect(
        insertRequest({ operationId: '22222222-2222-2222-2222-222222222222' }),
      ).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
      await expect(insertRequest({ code: 'HS-2026-12-00002' })).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
      });
    });

    it('REJECTED thiếu loại hoặc mô tả lý do bị chặn; đủ cả hai thì được', async () => {
      const rejectedBase = { status: 'REJECTED' };
      await expect(
        insertRequest({ ...rejectedBase, rejectType: 'OTHER', rejectReason: null }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        insertRequest({ ...rejectedBase, rejectType: null, rejectReason: 'Lý do' }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        insertRequest({ ...rejectedBase, rejectType: 'BAD', rejectReason: 'Lý do' }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        insertRequest({ ...rejectedBase, rejectType: 'OTHER', rejectReason: 'Lý do' }),
      ).resolves.toBeTruthy();
    });

    it('chặn status ngoài enum, giờ lẻ phút, dưới 1 giờ và khác ngày', async () => {
      await expect(insertRequest({ status: 'DONE' })).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        insertRequest({ startsAt: '2026-12-28T01:15:00Z' }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insertRequest({ endsAt: T['08:00'] })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      await expect(
        insertRequest({ startsAt: T['13:00'], endsAt: '2026-12-29T01:00:00Z', dayPart: 'AFTERNOON' }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('initial_room_id bất biến', async () => {
      const { rows } = await insertRequest();
      const other = await createRoom({ buildingId: base.buildingIds.D });
      await expect(
        query('UPDATE booking_request SET initial_room_id = $1 WHERE id = $2', [other.id, rows[0].id]),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });

    it('version mặc định 1, submitted_at tự điền', async () => {
      const { rows } = await insertRequest();
      const r = await query('SELECT version, submitted_at FROM booking_request WHERE id = $1', [rows[0].id]);
      expect(r.rows[0].version).toBe(1);
      expect(r.rows[0].submitted_at).toBeInstanceOf(Date);
    });
  });

  describe('hold_equipment và request_equipment', () => {
    it('chặn quantity = 0 và dòng trùng khóa chính', async () => {
      const eq = await createEquipment();
      const { id: bookingId } = await hold();
      const { requestId } = await createRequest({
        applicantId: applicant.id,
        roomId: (await createRoom({ buildingId: base.buildingIds.E })).id,
        startsAt: T['08:00'],
        endsAt: T['10:00'],
      });
      for (const [table, col, id] of [
        ['hold_equipment', 'booking_id', bookingId],
        ['request_equipment', 'request_id', requestId],
      ]) {
        const insert = (q) =>
          query(`INSERT INTO ${table} (${col}, equipment_id, quantity) VALUES ($1, $2, $3)`, [id, eq.id, q]);
        await expect(insert(0)).rejects.toMatchObject({ code: CHECK_VIOLATION });
        await insert(2);
        await expect(insert(3)).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
      }
    });
  });

  describe('request_counter', () => {
    it('hai INSERT ... ON CONFLICT song song cho tháng mới trả 1 và 2', async () => {
      const take = () =>
        withTransaction(async (client) => {
          const { rows } = await query(
            `INSERT INTO request_counter (month, last_number) VALUES ('2027-01-01', 1)
             ON CONFLICT (month) DO UPDATE SET last_number = request_counter.last_number + 1
             RETURNING last_number`,
            [],
            client,
          );
          await client.query('SELECT pg_sleep(0.2)');
          return Number(rows[0].last_number);
        });
      const results = await runConcurrently([take, take]);
      expect(results.every((r) => r.status === 'fulfilled')).toBe(true);
      expect(results.map((r) => r.value).sort()).toEqual([1, 2]);
    });

    it('chặn last_number <= 0 và month không phải ngày đầu tháng', async () => {
      await expect(
        query("INSERT INTO request_counter (month, last_number) VALUES ('2027-01-01', 0)"),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(
        query("INSERT INTO request_counter (month, last_number) VALUES ('2027-01-15', 1)"),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });
  });

  describe('chỉ mục', () => {
    it('có chỉ mục hold_expires_at một phần cho TEMP_HOLD và hai chỉ mục của booking_request', async () => {
      const { rows } = await query(
        "SELECT indexdef FROM pg_indexes WHERE tablename IN ('room_booking', 'booking_request')",
      );
      const defs = rows.map((r) => r.indexdef).join('\n');
      expect(defs).toMatch(/hold_expires_at\)\s+WHERE.*TEMP_HOLD/);
      expect(defs).toMatch(/applicant_id, submitted_at DESC/);
      expect(defs).toMatch(/status, current_room_id, starts_at/);
    });
  });
});
