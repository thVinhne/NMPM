import { expect, it } from 'vitest';
import { admin, asRole, db, buildingId } from './platform-setup.js';

const rooms = '/api/rooms';
const input = () => ({ buildingId, code: 'E1', name: 'Phòng E', floor: -1, capacity: 30 });

it('allows signed-in reads and only admin writes', async () => {
  await (await asRole()).get(rooms).expect(401);
  for (const role of ['STAFF', 'APPLICANT']) {
    const agent = await asRole(role);
    for (const path of [rooms, '/api/campuses', '/api/buildings', '/api/equipment']) {
      await agent.get(path).expect(200);
      await agent.post(path).send(input()).expect(403);
      await agent.patch(path + '/1').send({}).expect(403);
    }
  }
});

it('validates rooms, reports conflicts, and retains inactive equipment', async () => {
  const create = changes => admin.post(rooms).send({ ...input(), ...changes });
  await create({ capacity: 0 }).expect(400);
  await create({ status: 'OUT_OF_SERVICE' }).expect(400);
  const { body: room } = await create({ outOfServiceReason: 'Lý do cũ' }).expect(201);
  expect(room).toMatchObject({ status: 'ACTIVE', outOfServiceReason: null });
  expect((await create().expect(409)).body.error.code).toBe('CONFLICT');
  const path = rooms + '/' + room.id;
  const { body: item } = await admin.post('/api/equipment').send({ name: 'Máy chiếu' }).expect(201);
  const equipment = [{ equipmentId: item.id, quantity: 2 }];
  const edit = () => admin.patch(path).send({ version: 1, equipment });
  expect((await edit().expect(200)).body.version).toBe(2);
  expect((await edit().expect(409)).body.error.code).toBe('STALE_VERSION');
  await admin.patch('/api/equipment/' + item.id).send({ active: false }).expect(200);
  await admin.get('/api/equipment?activeOnly=true').expect(200, { items: [] });
  expect((await admin.get(path).expect(200)).body.equipment).toEqual([{ ...equipment[0], name: item.name }]);
  expect((await admin.get(rooms).query({ query: 'E1', buildingId, status: 'ACTIVE' })).body.items).toHaveLength(1);
  await admin.delete(path).expect(404);
  expect((await db.query("SELECT * FROM audit_log WHERE action <> 'LOGIN'")).rowCount).toBe(4);
});

it('creates and edits campus and building, rolling back an invalid equipment update', async () => {
  const { body: campus } = await admin.post('/api/campuses').send({ code: 'K', name: 'K' }).expect(201);
  await admin.patch('/api/campuses/' + campus.id).send({ name: 'K2' }).expect(200);
  const { body } = await admin.post('/api/buildings').send({ campusId: campus.id, code: 'T', name: 'T' }).expect(201);
  await admin.patch('/api/buildings/' + body.id).send({ name: 'T2' }).expect(200);
  const { body: room } = await admin.post(rooms).send(input()).expect(201);
  const path = rooms + '/' + room.id;
  await admin.patch(path).send({ version: 1, capacity: 40, equipment: [{ equipmentId: 999, quantity: 1 }] }).expect(404);
  expect((await admin.get(path)).body).toMatchObject({ capacity: 30, version: 1 });
});
