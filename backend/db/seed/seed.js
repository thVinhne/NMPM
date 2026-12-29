import { readFile } from 'node:fs/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';
import bcrypt from 'bcrypt';
import { loadConfig } from '../../src/config/env.js';
import { pool, query, withTransaction } from '../../src/config/db.js';
import { password } from '../../src/modules/accounts/schemas.js';
import { deriveBuildingAndFloor, parseRoomsFile } from './rooms.js';

const DEFAULT_ROOMS_FILE = fileURLToPath(
  new URL('../../../docs/data/rooms-linh-trung.md', import.meta.url),
);
const CAMPUS = { code: 'LT', name: 'Cơ sở Linh Trung' };
const BCRYPT_ROUNDS = 10;

/**
 * Nạp dữ liệu khởi tạo (spec mục 6). Chạy lặp lại an toàn: mọi INSERT dùng
 * ON CONFLICT DO NOTHING nên dòng đã có (kể cả đã chỉnh tay) được giữ nguyên.
 */
export async function runSeed({ config, roomsFile = DEFAULT_ROOMS_FILE }) {
  if (!config?.adminEmail?.trim()) throw new Error('Thiếu ADMIN_EMAIL để tạo quản trị viên đầu tiên');
  if (!config.adminPassword) throw new Error('Thiếu ADMIN_PASSWORD để tạo quản trị viên đầu tiên');

  if (!password.safeParse(config.adminPassword).success) {
    throw new Error('ADMIN_PASSWORD phải từ 8 ký tự, có chữ hoa, chữ số và ký tự đặc biệt, tối đa 72 byte');
  }

  const rooms = parseRoomsFile(await readFile(roomsFile, 'utf8'));
  const placed = rooms.map((r) => ({ ...r, ...deriveBuildingAndFloor(r.code) }));
  const buildingCodes = [...new Set(placed.map((r) => r.buildingCode))];
  const adminEmail = config.adminEmail.trim().toLowerCase();
  // Băm ngoài giao dịch; chỉ dùng khi tài khoản chưa tồn tại.
  const passwordHash = await bcrypt.hash(config.adminPassword, BCRYPT_ROUNDS);

  await withTransaction(async (client) => {
    await query(
      `INSERT INTO account (email, password_hash, full_name, phone, role)
       VALUES ($1, $2, 'Quản trị viên', '0000000000', 'ADMIN')
       ON CONFLICT DO NOTHING`,
      [adminEmail, passwordHash],
      client,
    );
    const admin = await query('SELECT id, role FROM account WHERE lower(email) = $1', [adminEmail], client);
    if (admin.rows[0].role !== 'ADMIN') {
      throw new Error(`ADMIN_EMAIL (${adminEmail}) đã thuộc tài khoản không phải quản trị viên`);
    }

    await query(
      `INSERT INTO campus (code, name) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
      [CAMPUS.code, CAMPUS.name],
      client,
    );
    const campus = await query('SELECT id FROM campus WHERE code = $1', [CAMPUS.code], client);
    const campusId = campus.rows[0].id;

    for (const code of buildingCodes) {
      await query(
        `INSERT INTO building (campus_id, code, name) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING`,
        [campusId, code, `Dãy ${code}`],
        client,
      );
    }
    const buildings = await query('SELECT id, code FROM building WHERE campus_id = $1', [campusId], client);
    const buildingId = new Map(buildings.rows.map((b) => [b.code, b.id]));

    for (const r of placed) {
      await query(
        `INSERT INTO room (building_id, code, name, floor, capacity)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT DO NOTHING`,
        [buildingId.get(r.buildingCode), r.code, `Phòng ${r.code}`, r.floor, r.capacity],
        client,
      );
    }

    await query(
      `INSERT INTO day_part (code, start_time, end_time)
       VALUES ('MORNING', '07:30', '11:50'), ('AFTERNOON', '12:40', '17:00')
       ON CONFLICT DO NOTHING`,
      [],
      client,
    );
    await query(
      `INSERT INTO app_config (key, value_minutes, updated_by)
       VALUES ('HOLD_MINUTES', 15, $1) ON CONFLICT DO NOTHING`,
      [admin.rows[0].id],
      client,
    );
  });

  return { rooms: rooms.length };
}

// CLI: `node backend/db/seed/seed.js` (npm run seed)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const result = await runSeed({ config: loadConfig(process.env) });
    console.log(`Seed xong: ${result.rooms} phòng.`);
  } catch (err) {
    console.error('Seed thất bại:', err.message);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}
