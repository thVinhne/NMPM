import bcrypt from 'bcrypt';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, query } from '../../src/config/db.js';
import { rebuildTestDb, resetDb } from './db.js';
import { loadPa04Fixture } from './pa04.js';

describe('loadPa04Fixture', () => {
  beforeAll(async () => {
    await rebuildTestDb();
  });

  beforeEach(async () => {
    await resetDb();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('NDK_KHOA bị khóa, các tài khoản còn lại hoạt động đúng vai trò', async () => {
    const { accounts } = await loadPa04Fixture();
    const { rows } = await query('SELECT id, email, role, status FROM account ORDER BY id');
    const byId = new Map(rows.map((r) => [r.id, r]));
    expect(byId.get(accounts.NDK_KHOA.id).status).toBe('LOCKED');
    expect(accounts.NDK_KHOA.status).toBe('LOCKED');
    expect(byId.get(accounts.NDK1.id)).toMatchObject({ email: 'nguoidk01@example.com', role: 'APPLICANT', status: 'ACTIVE' });
    expect(byId.get(accounts.NDK2.id)).toMatchObject({ email: 'nguoidk02@example.com', role: 'APPLICANT' });
    expect(byId.get(accounts.NDK_KHOA.id).email).toBe('khoa01@example.com');
    expect(byId.get(accounts.CB1.id)).toMatchObject({ email: 'canbo01@example.com', role: 'STAFF' });
    expect(byId.get(accounts.QTV1.id)).toMatchObject({ email: 'admin01@example.com', role: 'ADMIN' });
    expect(rows).toHaveLength(5); // chỉ một quản trị viên: QTV1
  });

  it('mật khẩu khớp PA04 (Abc@12345, Canbo@123, Admin@123)', async () => {
    const { accounts } = await loadPa04Fixture();
    const expected = {
      NDK1: 'Abc@12345',
      NDK2: 'Abc@12345',
      NDK_KHOA: 'Abc@12345',
      CB1: 'Canbo@123',
      QTV1: 'Admin@123',
    };
    for (const [key, password] of Object.entries(expected)) {
      expect(accounts[key].password).toBe(password);
      const { rows } = await query('SELECT password_hash FROM account WHERE id = $1', [accounts[key].id]);
      expect(await bcrypt.compare(password, rows[0].password_hash)).toBe(true);
    }
  });

  it('bốn phòng đúng sức chứa, tòa, tầng 1; F101 có 80 chỗ', async () => {
    const { rooms } = await loadPa04Fixture();
    expect(rooms.F101.capacity).toBe(80);
    const { rows } = await query(
      `SELECT r.id, r.code, r.capacity, r.floor, b.code AS building
       FROM room r JOIN building b ON b.id = r.building_id ORDER BY r.code`,
    );
    expect(rows.map(({ code, capacity, floor, building }) => ({ code, capacity, floor, building }))).toEqual([
      { code: 'D101', capacity: 70, floor: 1, building: 'D' },
      { code: 'E101', capacity: 40, floor: 1, building: 'E' },
      { code: 'F101', capacity: 80, floor: 1, building: 'F' },
      { code: 'G101', capacity: 80, floor: 1, building: 'G' },
    ]);
    expect(rooms.D101.id).toBe(rows[0].id);
  });

  it('mỗi phòng có máy chiếu ×1 và micro ×2', async () => {
    const { equipment } = await loadPa04Fixture();
    const { rows } = await query('SELECT room_id, equipment_id, quantity FROM room_equipment');
    expect(rows).toHaveLength(8);
    for (const r of rows) {
      expect(r.quantity).toBe(r.equipment_id === equipment.projector.id ? 1 : 2);
    }
    expect(rows.filter((r) => r.equipment_id === equipment.mic.id)).toHaveLength(4);
  });

  it('CB1 có phạm vi cả cơ sở Linh Trung', async () => {
    const { accounts } = await loadPa04Fixture();
    const { rows } = await query(
      `SELECT s.building_id, c.name FROM management_scope s JOIN campus c ON c.id = s.campus_id
       WHERE s.staff_id = $1`,
      [accounts.CB1.id],
    );
    expect(rows).toHaveLength(1);
    expect(rows[0].building_id).toBeNull();
    expect(rows[0].name).toMatch(/Linh Trung/);
  });

  it('clock bắt đầu ngày 07/12/2026 (giờ Việt Nam)', async () => {
    const { clock } = await loadPa04Fixture();
    expect(clock.now().toISOString()).toBe('2026-12-07T01:00:00.000Z');
    const local = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' }).format(clock.now());
    expect(local).toBe('2026-12-07');
  });

  it('schedule_coverage đủ các ngày 14–21/12/2026 cho cả bốn phòng', async () => {
    await loadPa04Fixture();
    const { rows } = await query(
      `SELECT to_char(date, 'YYYY-MM-DD') AS d, count(*)::int AS n,
              bool_and(class_complete AND exam_complete) AS full
       FROM schedule_coverage GROUP BY date ORDER BY date`,
    );
    expect(rows.map((r) => r.d)).toEqual([
      '2026-12-14', '2026-12-15', '2026-12-16', '2026-12-17',
      '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21',
    ]);
    expect(rows.every((r) => r.n === 4 && r.full)).toBe(true);
  });

  it('có app_config HOLD_MINUTES = 15 và đủ hai day_part', async () => {
    await loadPa04Fixture();
    expect((await query('SELECT value_minutes FROM app_config')).rows).toEqual([{ value_minutes: 15 }]);
    expect((await query('SELECT count(*)::int AS n FROM day_part')).rows[0].n).toBe(2);
  });

  it('chạy hai lần liên tiếp sau resetDb không lỗi và cho cùng dữ liệu', async () => {
    await loadPa04Fixture();
    await resetDb();
    const second = await loadPa04Fixture();
    expect((await query('SELECT count(*)::int AS n FROM account')).rows[0].n).toBe(5);
    expect((await query('SELECT count(*)::int AS n FROM room')).rows[0].n).toBe(4);
    expect(second.rooms.F101.capacity).toBe(80);
  });

  it('tùy chọn coverage: 14 ngày kể từ ngày cho trước (dùng cho e2e)', async () => {
    await loadPa04Fixture({ coverageFrom: '2027-03-01', coverageDays: 14 });
    const { rows } = await query(
      `SELECT to_char(min(date), 'YYYY-MM-DD') AS first, to_char(max(date), 'YYYY-MM-DD') AS last,
              count(DISTINCT date)::int AS days
       FROM schedule_coverage`,
    );
    expect(rows[0]).toEqual({ first: '2027-03-01', last: '2027-03-14', days: 14 });
  });
});
