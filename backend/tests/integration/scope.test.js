import { expect, it } from 'vitest';
import { db, createBaseData } from './accounts-setup.js';
import { staffCanAccessRoom, listStaffRoomIds } from '../../src/modules/accounts/scope.service.js';

it('limits access to assigned buildings or campuses and deduplicates overlapping scopes', async () => {
  const { staff } = await createBaseData();
  await db.query(`CREATE TABLE IF NOT EXISTS room (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, building_id bigint REFERENCES building,
    code text, name text, floor int, capacity int
  )`);
  await db.query(`INSERT INTO campus(code,name) VALUES ('LT','LT'), ('X','X');
    INSERT INTO building(campus_id,code,name) VALUES (1,'E','E'), (1,'D','D'), (2,'X','X');
    INSERT INTO room(building_id,code,name,floor,capacity)
    VALUES (1,'E1','E1',1,30), (2,'D1','D1',1,30), (3,'X1','X1',1,30)`);
  await db.query('INSERT INTO management_scope(staff_id,campus_id,building_id) VALUES ($1,1,1)', [staff.id]);
  expect(await staffCanAccessRoom(db, staff.id, 1)).toBe(true);
  expect(await staffCanAccessRoom(db, staff.id, 2)).toBe(false);
  expect(await listStaffRoomIds(db, staff.id)).toEqual([1]);
  await db.query('INSERT INTO management_scope(staff_id,campus_id) VALUES ($1,1)', [staff.id]);
  expect(await staffCanAccessRoom(db, staff.id, 2)).toBe(true);
  expect(await listStaffRoomIds(db, staff.id)).toEqual([1, 2]);
});
