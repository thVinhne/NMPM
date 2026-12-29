import bcrypt from 'bcrypt';
import { query } from '../../src/config/db.js';
import { makeClock } from './clock.js';
import {
  TEST_PASSWORD,
  TEST_PASSWORD_HASH,
  createAccount,
  createBaseData,
  createCoverage,
  createEquipment,
  createRoom,
  setRoomEquipment,
} from './fixtures.js';

/** Dữ liệu nền PA04 (docs: PA04, mục "Dữ liệu nền dùng chung"). */
const ACCOUNTS = {
  NDK1: { email: 'nguoidk01@example.com', fullName: 'Người đăng ký 1', password: TEST_PASSWORD },
  NDK2: { email: 'nguoidk02@example.com', fullName: 'Người đăng ký 2', password: TEST_PASSWORD },
  NDK_KHOA: {
    email: 'khoa01@example.com',
    fullName: 'Người đăng ký bị khóa',
    password: TEST_PASSWORD,
    status: 'LOCKED',
  },
  CB1: { email: 'canbo01@example.com', fullName: 'Cán bộ 1', password: 'Canbo@123' },
  QTV1: { email: 'admin01@example.com', fullName: 'Quản trị viên 1', password: 'Admin@123' },
};

const ROOMS = [
  { code: 'D101', building: 'D', capacity: 70 },
  { code: 'E101', building: 'E', capacity: 40 },
  { code: 'F101', building: 'F', capacity: 80 },
  { code: 'G101', building: 'G', capacity: 80 },
];

const PA04_NOW = '2026-12-07T08:00:00+07:00';
const hashCache = new Map([[TEST_PASSWORD, TEST_PASSWORD_HASH]]);

async function hashOf(password) {
  if (!hashCache.has(password)) hashCache.set(password, await bcrypt.hash(password, 4));
  return hashCache.get(password);
}

function datesFrom(startIso, days) {
  const start = new Date(`${startIso}T00:00:00Z`);
  return Array.from({ length: days }, (_, i) =>
    new Date(start.getTime() + i * 86_400_000).toISOString().slice(0, 10),
  );
}

/**
 * Nạp dữ liệu nền PA04 vào CSDL hiện tại (gọi sau `resetDb`).
 * Mặc định: ngày hiện tại 07/12/2026, schedule_coverage cho 14–21/12/2026.
 * Tùy chọn (dùng cho e2e): `now`, `coverageFrom` (YYYY-MM-DD), `coverageDays`.
 */
export async function loadPa04Fixture({
  now = PA04_NOW,
  coverageFrom = '2026-12-14',
  coverageDays = 8,
} = {}) {
  const base = await createBaseData();

  // createBaseData đã tạo một quản trị viên: dùng chính nó làm QTV-1 để chỉ có một ADMIN.
  const accounts = {};
  const qtv = ACCOUNTS.QTV1;
  await query('UPDATE account SET email = $1, full_name = $2, password_hash = $3 WHERE id = $4', [
    qtv.email,
    qtv.fullName,
    await hashOf(qtv.password),
    base.adminId,
  ]);
  accounts.QTV1 = { id: base.adminId, email: qtv.email, role: 'ADMIN', status: 'ACTIVE', password: qtv.password };

  const roles = { NDK1: 'APPLICANT', NDK2: 'APPLICANT', NDK_KHOA: 'APPLICANT', CB1: 'STAFF' };
  for (const [key, role] of Object.entries(roles)) {
    const a = ACCOUNTS[key];
    const row = await createAccount({
      email: a.email,
      full_name: a.fullName,
      password_hash: await hashOf(a.password),
      role,
      status: a.status,
    });
    accounts[key] = { id: row.id, email: row.email, role: row.role, status: row.status, password: a.password };
  }

  await query('INSERT INTO management_scope (staff_id, campus_id) VALUES ($1, $2)', [
    accounts.CB1.id,
    base.campusId,
  ]);

  const projector = await createEquipment('Máy chiếu');
  const mic = await createEquipment('Micro');
  const rooms = {};
  for (const r of ROOMS) {
    const room = await createRoom({
      code: r.code,
      buildingId: base.buildingIds[r.building],
      capacity: r.capacity,
      floor: 1,
    });
    await setRoomEquipment(room.id, [
      { equipmentId: projector.id, quantity: 1 },
      { equipmentId: mic.id, quantity: 2 },
    ]);
    rooms[r.code] = { id: room.id, code: room.code, capacity: r.capacity };
  }

  for (const room of Object.values(rooms)) {
    for (const date of datesFrom(coverageFrom, coverageDays)) {
      await createCoverage(room.id, date);
    }
  }

  return {
    clock: makeClock(now),
    accounts,
    rooms,
    equipment: { projector: { id: projector.id }, mic: { id: mic.id } },
    base,
  };
}
