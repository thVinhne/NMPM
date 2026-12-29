import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, query } from '../../src/config/db.js';
import { deriveBuildingAndFloor, parseRoomsFile } from '../../db/seed/rooms.js';
import { runSeed } from '../../db/seed/seed.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { createAccount } from '../helpers/fixtures.js';

const ROOMS_FILE = fileURLToPath(new URL('../../../docs/data/rooms-linh-trung.md', import.meta.url));
const config = { adminEmail: 'Admin@Example.com', adminPassword: 'Admin@12345' };

const count = async (table) =>
  (await query(`SELECT count(*)::int AS n FROM ${table}`)).rows[0].n;

describe('deriveBuildingAndFloor', () => {
  it.each([
    ['D105', 'D', 1],
    ['PMT_D201', 'D', 2],
    ['E312', 'E', 3],
    ['F101', 'F', 1],
    ['G501', 'G', 5],
    ['NĐH5.10', 'NĐH', 5],
    ['NĐH4.1', 'NĐH', 4],
  ])('%s → %s, tầng %i', (code, buildingCode, floor) => {
    expect(deriveBuildingAndFloor(code)).toEqual({ buildingCode, floor });
  });

  it('ném lỗi với mã phòng không nhận ra', () => {
    expect(() => deriveBuildingAndFloor('X101')).toThrow(/X101/);
    expect(() => deriveBuildingAndFloor('D')).toThrow(/D/);
  });
});

describe('parseRoomsFile', () => {
  it('đọc docs/data/rooms-linh-trung.md ra đúng 89 phòng, không trùng mã', async () => {
    const rooms = parseRoomsFile(await readFile(ROOMS_FILE, 'utf8'));
    expect(rooms).toHaveLength(89);
    expect(new Set(rooms.map((r) => r.code)).size).toBe(89);
    expect(rooms.find((r) => r.code === 'E104')).toEqual({ code: 'E104', capacity: 180 });
    expect(rooms.find((r) => r.code === 'NĐH8.8')).toEqual({ code: 'NĐH8.8', capacity: 120 });
  });

  it('ném lỗi khi tổng khai báo không khớp số dòng', () => {
    const md = '**Tổng số phòng giữ lại: 2**\n\n| Phòng | Sức chứa |\n|---|---|\n| D105 | 140 |\n';
    expect(() => parseRoomsFile(md)).toThrow(/2/);
  });

  it('ném lỗi khi mã phòng trùng', () => {
    const md = '| Phòng | Sức chứa |\n|---|---|\n| D105 | 140 |\n| D105 | 100 |\n';
    expect(() => parseRoomsFile(md)).toThrow(/D105/);
  });
});

describe('runSeed', () => {
  beforeAll(async () => {
    await rebuildTestDb();
  });

  beforeEach(async () => {
    await resetDb();
  });

  afterAll(async () => {
    await pool.end();
  });

  it('nạp 89 phòng, 5 tòa, 1 cơ sở, 2 day_part, app_config và 1 quản trị viên', async () => {
    const result = await runSeed({ config, roomsFile: ROOMS_FILE });
    expect(result).toEqual({ rooms: 89 });

    expect(await count('room')).toBe(89);
    expect(await count('building')).toBe(5);
    const campus = await query('SELECT name FROM campus');
    expect(campus.rows).toHaveLength(1);
    expect(campus.rows[0].name).toMatch(/Linh Trung/);

    const parts = await query(
      "SELECT code, to_char(start_time, 'HH24:MI') AS s, to_char(end_time, 'HH24:MI') AS e FROM day_part ORDER BY code",
    );
    expect(parts.rows).toEqual([
      { code: 'AFTERNOON', s: '12:40', e: '17:00' },
      { code: 'MORNING', s: '07:30', e: '11:50' },
    ]);

    const admins = await query("SELECT id, email, password_hash FROM account WHERE role = 'ADMIN'");
    expect(admins.rows).toHaveLength(1);
    expect(admins.rows[0].email.toLowerCase()).toBe(config.adminEmail.toLowerCase());
    expect(admins.rows[0].password_hash).not.toBe(config.adminPassword);
    expect(admins.rows[0].password_hash).toMatch(/^\$2[aby]\$/);

    const cfg = await query('SELECT key, value_minutes, updated_by FROM app_config');
    expect(cfg.rows).toEqual([
      { key: 'HOLD_MINUTES', value_minutes: 15, updated_by: admins.rows[0].id },
    ]);
  });

  it('phòng gắn đúng tòa, tầng và sức chứa', async () => {
    await runSeed({ config, roomsFile: ROOMS_FILE });
    const { rows } = await query(
      `SELECT r.code, r.floor, r.capacity, r.status, b.code AS building
       FROM room r JOIN building b ON b.id = r.building_id
       WHERE r.code IN ('PMT_D201', 'E104', 'NĐH5.10')
       ORDER BY r.code`,
    );
    expect(rows).toEqual([
      { code: 'E104', floor: 1, capacity: 180, status: 'ACTIVE', building: 'E' },
      { code: 'NĐH5.10', floor: 5, capacity: 60, status: 'ACTIVE', building: 'NĐH' },
      { code: 'PMT_D201', floor: 2, capacity: 35, status: 'ACTIVE', building: 'D' },
    ]);
  });

  it('chạy lần hai: số dòng không đổi và không đổi mật khẩu đã có', async () => {
    await runSeed({ config, roomsFile: ROOMS_FILE });
    const tables = ['account', 'campus', 'building', 'room', 'day_part', 'app_config'];
    const before = await Promise.all(tables.map(count));
    const hashBefore = (await query("SELECT password_hash FROM account WHERE role = 'ADMIN'")).rows[0];

    await expect(runSeed({ config, roomsFile: ROOMS_FILE })).resolves.toEqual({ rooms: 89 });

    expect(await Promise.all(tables.map(count))).toEqual(before);
    const hashAfter = (await query("SELECT password_hash FROM account WHERE role = 'ADMIN'")).rows[0];
    expect(hashAfter).toEqual(hashBefore);
  });

  it('không ghi đè sức chứa đã chỉnh tay khi chạy lại', async () => {
    await runSeed({ config, roomsFile: ROOMS_FILE });
    await query("UPDATE room SET capacity = 999 WHERE code = 'E104'");
    await runSeed({ config, roomsFile: ROOMS_FILE });
    const { rows } = await query("SELECT capacity FROM room WHERE code = 'E104'");
    expect(rows[0].capacity).toBe(999);
  });

  it('ném lỗi và không ghi gì khi ADMIN_EMAIL thuộc tài khoản không phải quản trị viên', async () => {
    await createAccount({ email: 'admin@example.com', role: 'APPLICANT' });
    await expect(runSeed({ config, roomsFile: ROOMS_FILE })).rejects.toThrow(/ADMIN_EMAIL/);
    expect(await count('account')).toBe(1);
    expect(await count('room')).toBe(0);
    expect(await count('app_config')).toBe(0);
  });

  it.each(['x', 'abcdefgh', 'Abcdefgh1'])('từ chối mật khẩu quản trị viên yếu %s và không ghi gì', async (adminPassword) => {
    await expect(runSeed({ config: { adminEmail: 'a@b.c', adminPassword }, roomsFile: ROOMS_FILE }))
      .rejects.toThrow(/ADMIN_PASSWORD/);
    expect(await count('account')).toBe(0);
  });

  it('ném lỗi và không ghi gì khi thiếu ADMIN_EMAIL hoặc ADMIN_PASSWORD', async () => {
    await expect(
      runSeed({ config: { adminEmail: '', adminPassword: 'x' }, roomsFile: ROOMS_FILE }),
    ).rejects.toThrow(/ADMIN_EMAIL/);
    await expect(
      runSeed({ config: { adminEmail: 'a@b.c', adminPassword: undefined }, roomsFile: ROOMS_FILE }),
    ).rejects.toThrow(/ADMIN_PASSWORD/);
    expect(await count('room')).toBe(0);
    expect(await count('account')).toBe(0);
  });
});
