import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import * as db from '../../src/config/db.js';
import { makeClock, runConcurrently } from '../helpers/clock.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import { createBaseData, createRoom, createAccount, createAuditLog, createRequest } from '../helpers/fixtures.js';
import { enqueue } from '../../src/modules/notifications/outbox.js';
import { processDueEmails } from '../../src/modules/notifications/email.service.js';
import { EmailSendError, EmailUnknownError } from '../../src/modules/notifications/adapter.js';
import { renderEmail } from '../../src/modules/notifications/templates.js';

const minute = 60000;
function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}
const content = { requestCode: 'HS-2026-12-00001', activityName: 'Họp', roomCode: 'E1', roomName: 'Phòng E1',
  startsAt: '2026-12-21T01:00:00Z', endsAt: '2026-12-21T02:00:00Z' };
let input, clock;
const run = send => processDueEmails({ db, adapter: { send }, clock, workerId: 'test' });
const email = async () => (await db.query('SELECT * FROM email_outbox ORDER BY id')).rows[0];
const attempts = async () => (await db.query('SELECT * FROM email_attempt ORDER BY attempt_no')).rows;

beforeAll(rebuildTestDb);
afterAll(() => db.pool.end());
beforeEach(async () => {
  await resetDb();
  const { buildingIds } = await createBaseData();
  const room = await createRoom({ buildingId: Object.values(buildingIds)[0] });
  const applicant = await createAccount();
  const { requestId } = await createRequest({ ...content, applicantId: applicant.id, roomId: room.id });
  input = { auditLogId: await createAuditLog({ requestId }), requestId, recipient: applicant.email, kind: 'RECEIVED', content };
  expect(await db.withTransaction(client => enqueue(client, input))).toBeTypeOf('number');
  clock = makeClock((await email()).created_at);
  clock.advance(minute);
});

it('deduplicates and sends once with competing workers', async () => {
  expect(await enqueue(db, input)).toBeNull();
  const row = await email();
  expect(row.next_attempt_at).toEqual(row.created_at);
  const send = vi.fn(async () => ({ providerRequestId: 'abc' }));
  const results = await runConcurrently([() => run(send), () => run(send)]);
  expect(results.map(r => r.value.processed).sort()).toEqual([0, 1]);
  await run(send);
  expect(send).toHaveBeenCalledTimes(1);
  expect(send.mock.calls[0][0].idempotencyKey).toBe(String(row.id));
  expect(await email()).toMatchObject({ status: 'ACCEPTED', accepted_at: clock.now() });
  expect(await attempts()).toMatchObject([{ result: 'ACCEPTED', provider_request_id: 'abc' }]);
});

it('TC-22: waits 10, 20 and 30 minutes then stops without changing the request', async () => {
  const send = vi.fn(async () => { throw new EmailSendError('private detail'); });
  for (let n = 1; n <= 4; n++) {
    expect(await run(send)).toEqual({ processed: 1 });
    const row = await email();
    expect(row.attempt_count).toBe(n);
    expect(row.last_error).not.toContain('private');
    if (n < 4) {
      expect(+row.next_attempt_at).toBe(+clock.now() + n * 10 * minute);
      expect(await run(send)).toEqual({ processed: 0 });
      clock.advance(n * 10 * minute);
    }
  }
  clock.advance(60 * minute);
  await run(send);
  expect(send).toHaveBeenCalledTimes(4);
  expect(await email()).toMatchObject({ status: 'UNSENT', next_attempt_at: null });
  expect((await attempts()).map(a => a.result)).toEqual(Array(4).fill('ERROR'));
  expect((await db.query('SELECT status FROM booking_request')).rows[0].status).toBe('PENDING');
});

it('logs why a delivery failed, without the recipient or content', async () => {
  const logger = { warn: vi.fn() };
  const cause = Object.assign(new Error('connect ECONNREFUSED'), { code: 'ESOCKET' });
  await processDueEmails({ db, clock, logger,
    adapter: { send: async () => { throw new EmailSendError('SMTP_REJECTED', { cause }); } } });
  expect(logger.warn).toHaveBeenCalledWith({ task: 'email', emailId: Number((await email()).id),
    result: 'ERROR', code: 'ESOCKET' });
});

it('does not retry uncertain delivery', async () => {
  const send = vi.fn(async () => { throw new EmailUnknownError(); });
  await run(send);
  await run(send);
  expect(send).toHaveBeenCalledTimes(1);
  expect((await email()).status).toBe('UNKNOWN');
  expect((await attempts())[0].result).toBe('UNKNOWN');
});

it('reconciles an expired lease and ignores a late successful response', async () => {
  const entered = deferred();
  const pending = deferred();
  const first = run(() => { entered.resolve(); return pending.promise; });
  await entered.promise;
  clock.advance(60 * minute);
  const second = vi.fn();
  await run(second);
  pending.resolve({ providerRequestId: 'late' });
  await first;
  expect(second).not.toHaveBeenCalled();
  expect((await email()).status).toBe('UNKNOWN');
  expect(await attempts()).toMatchObject([{ result: 'UNKNOWN' }]);
});

it('ends a hanging attempt after ten seconds', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
  try {
    const entered = deferred();
    const processing = run(() => { entered.resolve(); return new Promise(() => {}); });
    await entered.promise;
    await vi.advanceTimersByTimeAsync(10001);
    await processing;
    expect((await email()).status).toBe('UNKNOWN');
  } finally {
    vi.useRealTimers();
  }
});

it('claims at most twenty messages per run', async () => {
  for (let i = 0; i < 20; i++) await enqueue(db, { ...input, recipient: 'test' + i + '@example.com' });
  const send = async () => ({ providerRequestId: 'ok' });
  expect(await run(send)).toEqual({ processed: 20 });
  expect(await run(send)).toEqual({ processed: 1 });
});

it('renders old and new rooms and the reason', () => {
  const { text } = renderEmail('ROOM_CHANGED', { ...content, oldRoomCode: 'A4', oldRoomName: 'A',
    newRoomCode: 'D2', newRoomName: 'D', reason: 'Mất điện' });
  for (const value of ['A4', 'D2', 'Mất điện']) expect(text).toContain(value);
});
