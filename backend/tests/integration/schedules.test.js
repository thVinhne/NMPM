import { beforeEach, expect, it } from 'vitest';
import { admin, asRole, buildingId, db } from './platform-setup.js';
import { createRoom } from '../helpers/fixtures.js';

let roomId;
const date = '2026-12-14';
const schedules = '/api/schedules';
const blocks = '/api/room-blocks';
const coverage = '/api/schedule-coverage';
const config = '/api/config/hold-minutes';
const times = { startsAt: '2026-12-14T01:00:00Z', endsAt: '2026-12-14T02:00:00Z' };
beforeEach(async () => { roomId = Number((await createRoom({ buildingId })).id); });

it('expands weekly classes, confirms coverage and withdraws without deleting', async () => {
  const input = { roomId, kind: 'CLASS', content: 'Toán', repeatWeeks: 2,
    slots: { date, kind: 'THEORY', fromPeriod: 1, toPeriod: 2 },
    coverage: { classComplete: true, examComplete: false } };
  const { body: { items } } = await admin.post(schedules).send(input).expect(201);
  expect(items.map(i => i.startsAt)).toEqual(['2026-12-14T00:30:00.000Z', '2026-12-21T00:30:00.000Z']);
  expect((await admin.get(coverage).query({ roomId, date: '2026-12-21' })).body.classComplete).toBe(true);
  const path = schedules + '/' + items[0].id;
  const patch = () => admin.patch(path).send({ version: 1, active: false });
  await patch().expect(200);
  expect((await patch().expect(409)).body.error.code).toBe('STALE_VERSION');
  const list = await admin.get(schedules).query({ roomId, date }).expect(200);
  expect(list.body.items).toMatchObject([{ active: false, version: 2 }]);
});

it('validates exam intervals in local time and stores coverage', async () => {
  const create = endsAt => admin.post(schedules).send({ roomId, kind: 'EXAM', content: 'Thi', ...times, endsAt });
  await create(times.startsAt).expect(400);
  await create('2026-12-14T17:00:00Z').expect(400);
  await create(times.endsAt).expect(201);
  const data = { roomId, date, classComplete: false, examComplete: true };
  await admin.put(coverage).send(data).expect(200, data);
  await admin.get(coverage).query({ roomId, date }).expect(200, data);
});

it('reserves incident blocks for incident handling and requires reasons', async () => {
  const create = (blockType, reason) => admin.post(blocks).send({ roomId, blockType, reason, ...times });
  await create('INCIDENT', 'Sự cố').expect(400);
  for (const kind of ['MAINTENANCE', 'OTHER']) await create(kind).expect(400);
  const { body } = await create('MAINTENANCE', 'Sửa cửa').expect(201);
  await admin.patch(blocks + '/' + body.id).send({ active: false, version: 1 }).expect(200);
  expect((await admin.get(blocks)).body.items[0].active).toBe(false);
});

it('protects config and applies version checks and audit', async () => {
  const staff = await asRole('STAFF');
  for (const path of [config, coverage, schedules, blocks]) await staff.get(path).expect(403);
  const put = valueMinutes => admin.put(config).send({ valueMinutes, version: 1 });
  await put(0).expect(400);
  await put(20).expect(200, { valueMinutes: 20, version: 2 });
  await put(30).expect(409);
  await admin.get(config).expect(200, { valueMinutes: 20, version: 2 });
  expect((await db.query("SELECT * FROM audit_log WHERE object_type='APP_CONFIG'")).rowCount).toBe(1);
});
