import { randomUUID } from 'node:crypto';
import { expect, it } from 'vitest';
import { db, createBaseData } from './accounts-setup.js';
import { write } from '../../src/common/audit.js';

const entry = { objectType: 'ACCOUNT', objectId: 1, action: 'LOCK', correlationId: randomUUID() };

it('stores the actor, snapshots and correlation ID, including system actions', async () => {
  const { admin } = await createBaseData();
  const before = { status: 'ACTIVE' };
  const after = { status: 'LOCKED' };
  const id = await write(db.pool, { ...entry, actorId: admin.id, before, after });
  expect(id).toBeTypeOf('number');
  await write(db.pool, entry);
  const { rows } = await db.query('SELECT * FROM audit_log ORDER BY id');
  expect(rows[0]).toMatchObject({ actor_id: admin.id, object_type: 'ACCOUNT', action: 'LOCK',
    data_before: before, data_after: after, correlation_id: entry.correlationId });
  expect(rows[1].actor_id).toBeNull();
});

it.each(['password', 'token', 'passwordHash', 'tokenHash'])('rejects nested %s', async key => {
  for (const side of ['before', 'after']) {
    await expect(write(db.pool, { ...entry, [side]: { nested: [{ [key]: 'x' }] } })).rejects.toThrow();
  }
  expect((await db.query('SELECT * FROM audit_log')).rows).toHaveLength(0);
});

it('rolls back with the caller', async () => {
  await expect(db.withTransaction(async client => {
    await write(client, entry);
    throw new Error('rollback');
  })).rejects.toThrow('rollback');
  expect((await db.query('SELECT * FROM audit_log')).rows).toHaveLength(0);
});
