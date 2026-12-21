import { query, withTransaction } from '../../src/config/db.js';

/** Băm bcrypt (cost 4) cố định của mật khẩu thô Abc@12345, dùng chung cho mọi tài khoản test. */
export const TEST_PASSWORD = 'Abc@12345';
export const TEST_PASSWORD_HASH = '$2b$04$.tCnPZdHzq0.wPrb6sW0z.wzJza2Ln6fmYfLlRUn9clK1YA7.XOIq';

let accountSeq = 0;

export async function createAccount(overrides = {}) {
  accountSeq += 1;
  const row = {
    email: `user${accountSeq}@example.com`,
    password_hash: TEST_PASSWORD_HASH,
    full_name: `Người dùng ${accountSeq}`,
    phone: '0900000000',
    role: 'APPLICANT',
    ...overrides,
  };
  const { rows } = await query(
    `INSERT INTO account (email, password_hash, full_name, phone, role${row.status ? ', status' : ''})
     VALUES ($1, $2, $3, $4, $5${row.status ? ', $6' : ''})
     RETURNING id, email, role, status`,
    [row.email, row.password_hash, row.full_name, row.phone, row.role, ...(row.status ? [row.status] : [])],
  );
  return rows[0];
}

const BUILDING_CODES = { D: 'D', E: 'E', F: 'F', G: 'G', NDH: 'NĐH' };
let roomSeq = 0;
let equipmentSeq = 0;

/** Cơ sở Linh Trung, 5 tòa, hai dòng day_part, một quản trị viên, app_config 15 phút. */
export async function createBaseData() {
  const admin = await createAccount({ role: 'ADMIN' });
  const { rows: campus } = await query(
    "INSERT INTO campus (code, name) VALUES ('LT', 'Cơ sở Linh Trung') RETURNING id",
  );
  const campusId = campus[0].id;
  const buildingIds = {};
  for (const [key, code] of Object.entries(BUILDING_CODES)) {
    const { rows } = await query(
      'INSERT INTO building (campus_id, code, name) VALUES ($1, $2, $3) RETURNING id',
      [campusId, code, `Dãy ${code}`],
    );
    buildingIds[key] = rows[0].id;
  }
  await query(
    `INSERT INTO day_part (code, start_time, end_time)
     VALUES ('MORNING', '07:30', '11:50'), ('AFTERNOON', '12:40', '17:00')`,
  );
  await query(
    "INSERT INTO app_config (key, value_minutes, updated_by) VALUES ('HOLD_MINUTES', 15, $1)",
    [admin.id],
  );
  return { campusId, buildingIds, adminId: admin.id };
}

export async function createRoom({ code, buildingId, capacity = 50, floor = 1, status } = {}) {
  roomSeq += 1;
  const roomCode = code ?? `R${roomSeq}`;
  const { rows } = await query(
    `INSERT INTO room (building_id, code, name, floor, capacity${status ? ', status, out_of_service_reason' : ''})
     VALUES ($1, $2, $3, $4, $5${status ? ", $6, $7" : ''})
     RETURNING id, code`,
    [
      buildingId,
      roomCode,
      `Phòng ${roomCode}`,
      floor,
      capacity,
      ...(status ? [status, status === 'OUT_OF_SERVICE' ? 'Đang sửa chữa' : null] : []),
    ],
  );
  return rows[0];
}

export async function createEquipment(name) {
  equipmentSeq += 1;
  const { rows } = await query('INSERT INTO equipment (name) VALUES ($1) RETURNING id', [
    name ?? `Thiết bị ${equipmentSeq}`,
  ]);
  return rows[0];
}

export async function setRoomEquipment(roomId, items) {
  await query('DELETE FROM room_equipment WHERE room_id = $1', [roomId]);
  for (const { equipmentId, quantity } of items) {
    await query('INSERT INTO room_equipment (room_id, equipment_id, quantity) VALUES ($1, $2, $3)', [
      roomId,
      equipmentId,
      quantity,
    ]);
  }
}

export async function createCoverage(roomId, dateStr, { classComplete = true, examComplete = true } = {}) {
  await query(
    `INSERT INTO schedule_coverage (room_id, date, class_complete, exam_complete)
     VALUES ($1, $2, $3, $4)
     ON CONFLICT (room_id, date) DO UPDATE
       SET class_complete = EXCLUDED.class_complete, exam_complete = EXCLUDED.exam_complete`,
    [roomId, dateStr, classComplete, examComplete],
  );
}

export async function createSchedule({ roomId, kind = 'CLASS', startsAt, endsAt }) {
  const { rows } = await query(
    `INSERT INTO class_exam_schedule (room_id, kind, content, starts_at, ends_at)
     VALUES ($1, $2, 'Lịch test', $3, $4) RETURNING id`,
    [roomId, kind, startsAt, endsAt],
  );
  return rows[0];
}

export async function createBlock({ roomId, blockType = 'MAINTENANCE', startsAt, endsAt }) {
  const { rows } = await query(
    `INSERT INTO room_block (room_id, block_type, reason, starts_at, ends_at)
     VALUES ($1, $2, 'Khoảng chặn test', $3, $4) RETURNING id`,
    [roomId, blockType, startsAt, endsAt],
  );
  return rows[0];
}

/** Dòng nhật ký tối thiểu; trả audit_log.id dạng số. */
export async function createAuditLog({ actorId = null, requestId = null, action = 'TEST_ACTION' } = {}) {
  const { rows } = await query(
    `INSERT INTO audit_log (actor_id, request_id, object_type, object_id, action, correlation_id)
     VALUES ($1, $2, 'test', '1', $3, gen_random_uuid())
     RETURNING id`,
    [actorId, requestId, action],
  );
  return Number(rows[0].id);
}

let requestSeq = 0;

/** Mã buổi suy ra từ giờ địa phương của $n (đã ép ::timestamptz). */
const dayPartSql = (n) =>
  `(CASE WHEN ($${n}::timestamptz AT TIME ZONE 'Asia/Ho_Chi_Minh')::time < '12:00' THEN 'MORNING' ELSE 'AFTERNOON' END)`;

/** Chỗ giữ tạm (TEMP_HOLD) chưa gắn hồ sơ. */
export async function createHold({
  roomId,
  applicantId,
  startsAt,
  endsAt,
  holdExpiresAt,
  dayPartCode,
  attendeeCount = 30,
}) {
  const { rows } = await query(
    `INSERT INTO room_booking
       (room_id, applicant_id, day_part_code, attendee_count, starts_at, ends_at, status, hold_expires_at)
     VALUES ($1, $2, COALESCE($3, ${dayPartSql(5)}), $4, $5::timestamptz, $6::timestamptz, 'TEMP_HOLD', $7)
     RETURNING id`,
    [roomId, applicantId, dayPartCode ?? null, attendeeCount, startsAt, endsAt, holdExpiresAt],
  );
  return rows[0];
}

/**
 * Hồ sơ kèm room_booking tương ứng, trong một giao dịch:
 * PENDING → REQUEST_HOLD, APPROVED → APPROVED, trạng thái khác → RELEASED.
 */
export async function createRequest({
  applicantId,
  roomId,
  startsAt,
  endsAt,
  status = 'PENDING',
  code,
  attendeeCount = 30,
}) {
  requestSeq += 1;
  const bookingStatus = { PENDING: 'REQUEST_HOLD', APPROVED: 'APPROVED' }[status] ?? 'RELEASED';
  const rejected = status === 'REJECTED';
  return withTransaction(async (client) => {
    const { rows: req } = await query(
      `INSERT INTO booking_request
         (code, operation_id, request_fingerprint, applicant_id, initial_room_id, current_room_id,
          unit_name, activity_name, purpose, attendee_count, day_part_code, starts_at, ends_at,
          status, reject_reason_type, reject_reason)
       VALUES ($1, gen_random_uuid(), $2, $3, $4, $4, 'Đơn vị test', 'Hoạt động test', 'Mục đích test',
               $5, ${dayPartSql(6)}, $6::timestamptz, $7::timestamptz, $8, $9, $10)
       RETURNING id`,
      [
        code ?? `HS-TEST-${String(requestSeq).padStart(5, '0')}`,
        `fp-${requestSeq}`,
        applicantId,
        roomId,
        attendeeCount,
        startsAt,
        endsAt,
        status,
        rejected ? 'OTHER' : null,
        rejected ? 'Từ chối test' : null,
      ],
      client,
    );
    const requestId = req[0].id;
    const { rows: booking } = await query(
      `INSERT INTO room_booking
         (room_id, applicant_id, request_id, day_part_code, attendee_count, starts_at, ends_at, status, ended_at)
       VALUES ($1, $2, $3, ${dayPartSql(4)}, $5, $4::timestamptz, $6::timestamptz, $7, $8)
       RETURNING id`,
      [
        roomId,
        applicantId,
        requestId,
        startsAt,
        attendeeCount,
        endsAt,
        bookingStatus,
        bookingStatus === 'RELEASED' ? new Date() : null,
      ],
      client,
    );
    return { requestId, bookingId: booking[0].id };
  });
}
