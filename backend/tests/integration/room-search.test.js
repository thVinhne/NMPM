import { performance } from 'node:perf_hooks';
import supertest from 'supertest';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { runSeed } from '../../db/seed/seed.js';
import { createApp } from '../../src/app.js';
import { fromLocal } from '../../src/common/tz.js';
import * as db from '../../src/config/db.js';
import { loadConfig } from '../../src/config/env.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { createRequest, createRoom } from '../helpers/fixtures.js';
import { loadPa04Fixture } from '../helpers/pa04.js';

const date = '2026-12-14';
const at = (time, onDate = date) => fromLocal(onDate, time);
let fixture;
let api;
let applicantCookie;

beforeAll(rebuildTestDb);
beforeEach(async () => {
  await resetDb();
  fixture = await loadPa04Fixture();
  api = await createApi();
  applicantCookie = await signIn(fixture.accounts.NDK1);
});

async function createApi(database = db) {
  return supertest(await createApp({ db: database, clock: fixture.clock, config: loadConfig(process.env) }));
}

async function signIn({ email, password }) {
  const { headers } = await api.post('/api/auth/login').send({ email, password }).expect(200);
  return headers['set-cookie'][0].split(';')[0];
}

function search(payload = {}, cookie = applicantCookie) {
  const { equipment } = fixture;
  return api.post('/api/room-search').set('Cookie', cookie).send({
    dayPartCode: 'MORNING', startsAt: at('08:00'), endsAt: at('10:00'), attendeeCount: 45,
    equipment: [
      { equipmentId: Number(equipment.projector.id), quantity: 1 },
      { equipmentId: Number(equipment.mic.id), quantity: 2 },
    ],
    ...payload,
  });
}

describe('TC-09: tìm phòng theo sức chứa, thiết bị và lịch', () => {
  it('trả D101, F101 theo thứ tự, giữ nguyên lượt đặt đã có', async () => {
    const { bookingId } = await createRequest({
      applicantId: fixture.accounts.NDK2.id, roomId: fixture.rooms.G101.id,
      startsAt: at('09:00'), endsAt: at('10:30'), status: 'APPROVED',
    });
    const { body } = await search().expect(200);
    expect(body.rooms.map(({ code }) => code)).toEqual(['D101', 'F101']);
    expect(body.rooms[0]).toMatchObject({
      id: Number(fixture.rooms.D101.id), buildingId: Number(fixture.base.buildingIds.D),
      availability: 'FREE', capacity: 70, equipment: expect.arrayContaining([
        { equipmentId: Number(fixture.equipment.mic.id), name: 'Micro', quantity: 2 },
      ]),
    });
    expect(body).not.toHaveProperty('emptyReason');
    expect((await db.query('SELECT id, status FROM room_booking')).rows).toEqual([
      { id: bookingId, status: 'APPROVED' },
    ]);
  });

  it('lọc vị trí và trạng thái, xếp theo mã khi cùng sức chứa, giữ phòng thiếu coverage', async () => {
    const d = fixture.base.buildingIds.D;
    await createRoom({ code: 'D100', buildingId: d, capacity: 70, floor: 1 });
    await createRoom({ code: 'D102', buildingId: d, capacity: 50, floor: 1, status: 'OUT_OF_SERVICE' });
    await createRoom({ code: 'D201', buildingId: d, capacity: 50, floor: 2 });
    const { body } = await search({
      campusId: Number(fixture.base.campusId), buildingId: Number(d), floor: 1, equipment: [],
    }).expect(200);
    expect(body.rooms.map(({ code, availability }) => ({ code, availability }))).toEqual([
      { code: 'D100', availability: 'UNDETERMINED' },
      { code: 'D101', availability: 'FREE' },
    ]);
    expect(body).not.toHaveProperty('emptyReason');
  });

  it('trả UNDETERMINED khi lỗi đọc lịch và tìm lại được sau khi dữ liệu phục hồi', async () => {
    const readError = new Error('Không đọc được bảng schedule_coverage');
    const readAvailability = vi.fn(db.query).mockRejectedValueOnce(readError);
    const query = (sql, ...args) => sql.includes('schedule_coverage')
      ? readAvailability(sql, ...args)
      : db.query(sql, ...args);
    api = await createApi({ ...db, query });
    const logger = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const response = await search().expect(422);
      expect(response.body).toEqual({ error: {
        code: 'UNDETERMINED',
        message: 'Chưa xác định được lịch phòng. Vui lòng thử lại.',
        correlationId: response.headers['x-correlation-id'],
      } });
      expect(logger).toHaveBeenCalledWith(expect.objectContaining({
        correlationId: response.headers['x-correlation-id'], err: readError,
      }));
    } finally {
      logger.mockRestore();
    }
    const { body } = await search().expect(200);
    expect(body.rooms.map(({ code }) => code)).toEqual(['D101', 'F101', 'G101']);
  });

  it('trả NONE_ACTIVE hoặc ALL_BUSY theo bộ lọc', async () => {
    const buildingId = Number(fixture.base.buildingIds.D);
    await createRequest({
      applicantId: fixture.accounts.NDK2.id, roomId: fixture.rooms.D101.id,
      startsAt: at('10:00'), endsAt: at('11:00'),
    });
    await search({ buildingId }).expect(200, { rooms: [], emptyReason: 'ALL_BUSY' });
    await search({ buildingId, floor: 99 }).expect(200, { rooms: [], emptyReason: 'NONE_ACTIVE' });
  });

  it('hoàn thành trong 3 giây với 89 phòng seed và lịch rải đều', async () => {
    const result = await runSeed({
      config: { adminEmail: fixture.accounts.QTV1.email, adminPassword: fixture.accounts.QTV1.password },
    });
    expect(result.rooms).toBe(89);
    await db.query(`INSERT INTO schedule_coverage (room_id, date, class_complete, exam_complete)
                    SELECT id, $1, true, true FROM room ON CONFLICT DO NOTHING`, [date]);
    await db.query(`INSERT INTO class_exam_schedule (room_id, kind, content, starts_at, ends_at)
                    SELECT id, 'CLASS', 'Lịch thử tải', $1, $2 FROM room WHERE mod(id, 3) = 0`,
    [at('08:30'), at('09:30')]);
    const started = performance.now();
    const response = await search({ equipment: [], attendeeCount: 1 }).expect(200);
    expect(performance.now() - started).toBeLessThan(3000);
    expect(response.body.rooms.length).toBeGreaterThan(0);
  });
});

describe('TC-08: nguyên nhân không có phòng phù hợp', () => {
  it('phân biệt không đủ sức chứa và số lượng thiết bị', async () => {
    await search({ attendeeCount: 500 }).expect(200, { rooms: [], emptyReason: 'NO_CAPACITY' });
    await search({ equipment: [{ equipmentId: Number(fixture.equipment.mic.id), quantity: 3 }] })
      .expect(200, { rooms: [], emptyReason: 'NO_EQUIPMENT' });
  });
});

describe('TC-07: ngày tìm phòng và phân quyền', () => {
  it.each(['2026-12-13', '2026-12-22'])('trả lỗi cho ngày %s', async (onDate) => {
    const { body } = await search({ startsAt: at('08:00', onDate), endsAt: at('10:00', onDate) }).expect(400);
    expect(body.error).toMatchObject({
      code: 'VALIDATION_ERROR', details: { field: 'date', code: 'DATE_OUT_OF_RANGE' },
    });
  });

  it.each(['2026-12-14', '2026-12-21'])('chấp nhận ngày biên %s', async (onDate) => {
    await search({ startsAt: at('08:00', onDate), endsAt: at('10:00', onDate) }).expect(200);
  });

  it('chỉ cho người đăng ký đã đăng nhập tìm phòng', async () => {
    await api.post('/api/room-search').send({}).expect(401);
    await search({}, await signIn(fixture.accounts.CB1)).expect(403);
    await search({}, await signIn(fixture.accounts.QTV1)).expect(403);
  });

  it('trả 400 khi ID, số lượng hoặc ngày giờ sai định dạng', async () => {
    const { body } = await search({
      startsAt: '14/12/2026 08:00', buildingId: 0, equipment: [{ equipmentId: 1, quantity: 0 }],
    }).expect(400);
    expect(body.error).toMatchObject({
      code: 'VALIDATION_ERROR', details: { fields: expect.arrayContaining([
        expect.objectContaining({ path: 'startsAt' }),
        expect.objectContaining({ path: 'buildingId' }),
        expect.objectContaining({ path: 'equipment.0.quantity' }),
      ]) },
    });
  });
});

describe('TC-06: thời lượng tìm phòng tối thiểu một giờ', () => {
  it('trả lỗi cho 30 phút và chấp nhận 60 phút', async () => {
    const { body } = await search({ startsAt: at('10:00'), endsAt: at('10:30') }).expect(400);
    expect(body.error).toMatchObject({
      code: 'VALIDATION_ERROR', details: { field: 'endsAt', code: 'DURATION_TOO_SHORT' },
    });
    await search({ startsAt: at('10:00'), endsAt: at('11:00') }).expect(200);
  });
});
