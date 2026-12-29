import { beforeEach, expect, it } from 'vitest';
import { admin, asRole, buildingId, db } from './platform-setup.js';
import { createAccount, createAuditLog, createRequest, createRoom } from '../helpers/fixtures.js';
import { enqueue } from '../../src/modules/notifications/outbox.js';

const path = '/api/emails';
const code = 'HS-2026-12-00001';
let id;
beforeEach(async () => {
  const { id: roomId } = await createRoom({ buildingId });
  const { id: applicantId } = await createAccount();
  const { requestId } = await createRequest({
    applicantId, roomId, code, startsAt: '2026-12-21T01:00:00Z', endsAt: '2026-12-21T02:00:00Z',
  });
  for (const status of ['PENDING', 'UNSENT', 'UNKNOWN']) {
    const auditLogId = await createAuditLog({ requestId });
    id = await enqueue(db, { auditLogId, requestId, kind: 'RECEIVED', recipient: 'an@example.com', content: { requestCode: code } });
    await db.query('UPDATE email_outbox SET status=$1 WHERE id=$2', [status, id]);
  }
});

it('restricts both endpoints to admin', async () => {
  for (const role of [null, 'STAFF', 'APPLICANT']) {
    const user = await asRole(role);
    await user.get(path).expect(role ? 403 : 401);
    await user.get(path + '/' + id).expect(role ? 403 : 401);
  }
});

it('defaults to delivery problems, supports explicit status lists and omits private lease data', async () => {
  const { body } = await admin.get(path).expect(200);
  expect(body.items.map(item => item.status).sort()).toEqual(['UNKNOWN', 'UNSENT']);
  expect(body.items[0].requestCode).toBe(code);
  expect(body.items[0]).not.toHaveProperty('content');
  expect(body.items[0]).not.toHaveProperty('leaseToken');
  const pending = await admin.get(path + '?status=PENDING').expect(200);
  expect(pending.body.items).toMatchObject([{ status: 'PENDING' }]);
  const multiple = await admin.get(path + '?status=PENDING,UNKNOWN').expect(200);
  expect(multiple.body.items).toHaveLength(2);
  await admin.get(path + '?status=BAD').expect(400);
});

it('returns ordered attempts and the captured content', async () => {
  await db.query("UPDATE email_outbox SET attempt_count=2,last_error='DELIVERY_UNKNOWN' WHERE id=$1", [id]);
  await db.query(`INSERT INTO email_attempt(email_id,attempt_no,result,error)
    VALUES ($1,2,'UNKNOWN','DELIVERY_UNKNOWN'), ($1,1,'ERROR','SEND_FAILED')`, [id]);
  const { body } = await admin.get(path + '/' + id).expect(200);
  expect(body).toMatchObject({ id, requestCode: code, recipient: 'an@example.com', lastError: 'DELIVERY_UNKNOWN',
    content: { requestCode: code }, attempts: [{ attemptNo: 1, result: 'ERROR' }, { attemptNo: 2, result: 'UNKNOWN' }] });
  expect(body).not.toHaveProperty('leaseToken');
  await admin.get(path + '/0').expect(400);
  await admin.get(path + '/999').expect(404);
});
