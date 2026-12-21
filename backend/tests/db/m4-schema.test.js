import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { pool, query } from '../../src/config/db.js';
import { rebuildTestDb, resetDb } from '../helpers/db.js';
import {
  createAccount,
  createAuditLog,
  createBaseData,
  createRequest,
  createRoom,
} from '../helpers/fixtures.js';

const UNIQUE_VIOLATION = '23505';
const CHECK_VIOLATION = '23514';

describe('M4 schema: nhật ký, ảnh hưởng, email', () => {
  let base;
  let applicant;
  let room;

  beforeAll(async () => {
    await rebuildTestDb();
  });

  beforeEach(async () => {
    await resetDb();
    base = await createBaseData();
    applicant = await createAccount({ role: 'APPLICANT' });
    room = await createRoom({ buildingId: base.buildingIds.D });
  });

  afterAll(async () => {
    await pool.end();
  });

  const makeRequest = () =>
    createRequest({
      applicantId: applicant.id,
      roomId: room.id,
      startsAt: '2026-12-28T01:00:00Z',
      endsAt: '2026-12-28T03:00:00Z',
    });

  const insertEmail = async (overrides = {}) => {
    const e = {
      auditLogId: overrides.auditLogId,
      requestId: overrides.requestId,
      kind: 'RECEIVED',
      recipient: 'a@example.com',
      attemptCount: 0,
      ...overrides,
    };
    const { rows } = await query(
      `INSERT INTO email_outbox (audit_log_id, request_id, kind, recipient, content, attempt_count)
       VALUES ($1, $2, $3, $4, '{"subject":"x"}', $5) RETURNING id`,
      [e.auditLogId, e.requestId, e.kind, e.recipient, e.attemptCount],
    );
    return rows[0];
  };

  const insertEvent = async ({ roomId = room.id, incidentId = null, endsAt = null } = {}) => {
    const auditId = await createAuditLog();
    const { rows } = await query(
      `INSERT INTO impact_event
         (room_id, incident_id, audit_log_id, event_type, impact_starts_at, impact_ends_at, summary)
       VALUES ($1, $2, $3, 'INCIDENT', '2026-12-28T01:00:00Z', $4, 'Tóm tắt') RETURNING id`,
      [roomId, incidentId, auditId, endsAt],
    );
    return rows[0];
  };

  describe('audit_log chỉ thêm mới', () => {
    it('INSERT được, lưu jsonb và correlation_id', async () => {
      const id = await createAuditLog({ actorId: base.adminId, action: 'CREATE' });
      const { rows } = await query('SELECT action, actor_id, occurred_at FROM audit_log WHERE id = $1', [id]);
      expect(rows[0].action).toBe('CREATE');
      expect(rows[0].occurred_at).toBeInstanceOf(Date);
    });

    it('UPDATE bị trigger từ chối (append-only) và dòng giữ nguyên', async () => {
      const id = await createAuditLog({ action: 'ORIGINAL' });
      await expect(
        query("UPDATE audit_log SET action = 'CHANGED' WHERE id = $1", [id]),
      ).rejects.toThrow(/append-only/);
      const { rows } = await query('SELECT action FROM audit_log WHERE id = $1', [id]);
      expect(rows[0].action).toBe('ORIGINAL');
    });

    it('DELETE bị trigger từ chối (append-only) và dòng còn nguyên', async () => {
      const id = await createAuditLog();
      await expect(query('DELETE FROM audit_log WHERE id = $1', [id])).rejects.toThrow(/append-only/);
      const { rows } = await query('SELECT count(*)::int AS n FROM audit_log');
      expect(rows[0].n).toBe(1);
    });

    it('correlation_id bắt buộc; actor_id và request_id có thể null', async () => {
      await expect(
        query("INSERT INTO audit_log (object_type, object_id, action) VALUES ('t', '1', 'A')"),
      ).rejects.toMatchObject({ code: '23502' });
      const id = await createAuditLog();
      const { rows } = await query('SELECT actor_id, request_id FROM audit_log WHERE id = $1', [id]);
      expect(rows[0]).toEqual({ actor_id: null, request_id: null });
    });
  });

  describe('impact_event', () => {
    it('từ chối incident_id của phòng khác, chấp nhận cùng phòng (INSERT và UPDATE)', async () => {
      const otherRoom = await createRoom({ buildingId: base.buildingIds.D });
      const staff = await createAccount({ role: 'STAFF' });
      const { rows } = await query(
        "INSERT INTO incident (room_id, reporter_id, description) VALUES ($1, $2, 'Sự cố') RETURNING id",
        [room.id, staff.id],
      );
      const incidentId = rows[0].id;
      await expect(insertEvent({ roomId: otherRoom.id, incidentId })).rejects.toThrow(/incident/);
      const ok = await insertEvent({ incidentId });
      expect(ok.id).toBeTruthy();
      await expect(
        query('UPDATE impact_event SET room_id = $1 WHERE id = $2', [otherRoom.id, ok.id]),
      ).rejects.toThrow(/incident/);
    });

    it('impact_ends_at null được; có giá trị phải lớn hơn impact_starts_at', async () => {
      await expect(insertEvent()).resolves.toBeTruthy();
      await expect(insertEvent({ endsAt: '2026-12-28T01:00:00Z' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      await expect(insertEvent({ endsAt: '2026-12-28T03:00:00Z' })).resolves.toBeTruthy();
    });

    it('chặn event_type ngoài enum', async () => {
      const auditId = await createAuditLog();
      await expect(
        query(
          `INSERT INTO impact_event (room_id, audit_log_id, event_type, impact_starts_at, summary)
           VALUES ($1, $2, 'BAD', now(), 's')`,
          [room.id, auditId],
        ),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });
  });

  describe('request_impact', () => {
    const insertImpact = (eventId, requestId, { status = 'MONITORING', resolvedAt = null } = {}) =>
      query(
        'INSERT INTO request_impact (event_id, request_id, status, resolved_at) VALUES ($1, $2, $3, $4)',
        [eventId, requestId, status, resolvedAt],
      );

    it('RESOLVED thiếu resolved_at bị chặn; đủ thì được', async () => {
      const { requestId } = await makeRequest();
      const event = await insertEvent();
      await expect(insertImpact(event.id, requestId, { status: 'RESOLVED' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      await expect(
        insertImpact(event.id, requestId, { status: 'RESOLVED', resolvedAt: '2026-12-28T05:00:00Z' }),
      ).resolves.toBeTruthy();
    });

    it('khóa chính (event_id, request_id) chặn dòng trùng; status ngoài enum bị chặn', async () => {
      const { requestId } = await makeRequest();
      const event = await insertEvent();
      await insertImpact(event.id, requestId);
      await expect(insertImpact(event.id, requestId)).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
      const event2 = await insertEvent();
      await expect(insertImpact(event2.id, requestId, { status: 'X' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
    });

    it('có chỉ mục một phần theo request_id cho MONITORING', async () => {
      const { rows } = await query(
        "SELECT indexdef FROM pg_indexes WHERE tablename = 'request_impact' AND indexdef ILIKE '%MONITORING%'",
      );
      expect(rows).toHaveLength(1);
    });
  });

  describe('email_outbox', () => {
    it('chặn (audit_log_id, kind, recipient) trùng; khác kind hoặc recipient thì được', async () => {
      const { requestId } = await makeRequest();
      const auditLogId = await createAuditLog({ requestId });
      await insertEmail({ auditLogId, requestId });
      await expect(insertEmail({ auditLogId, requestId })).rejects.toMatchObject({
        code: UNIQUE_VIOLATION,
      });
      await expect(insertEmail({ auditLogId, requestId, kind: 'APPROVED' })).resolves.toBeTruthy();
      await expect(
        insertEmail({ auditLogId, requestId, recipient: 'b@example.com' }),
      ).resolves.toBeTruthy();
    });

    it('chặn attempt_count = 5 và âm; cho phép 4; status mặc định PENDING', async () => {
      const { requestId } = await makeRequest();
      const auditLogId = await createAuditLog({ requestId });
      await expect(insertEmail({ auditLogId, requestId, attemptCount: 5 })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      await expect(
        insertEmail({ auditLogId, requestId, attemptCount: -1 }),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
      const { id } = await insertEmail({ auditLogId, requestId, attemptCount: 4 });
      const { rows } = await query('SELECT status FROM email_outbox WHERE id = $1', [id]);
      expect(rows[0].status).toBe('PENDING');
    });

    it('chặn kind và status ngoài enum', async () => {
      const { requestId } = await makeRequest();
      const auditLogId = await createAuditLog({ requestId });
      await expect(insertEmail({ auditLogId, requestId, kind: 'SPAM' })).rejects.toMatchObject({
        code: CHECK_VIOLATION,
      });
      const { id } = await insertEmail({ auditLogId, requestId });
      await expect(
        query("UPDATE email_outbox SET status = 'DONE' WHERE id = $1", [id]),
      ).rejects.toMatchObject({ code: CHECK_VIOLATION });
    });
  });

  describe('email_attempt', () => {
    let emailId;

    beforeEach(async () => {
      const { requestId } = await makeRequest();
      const auditLogId = await createAuditLog({ requestId });
      emailId = (await insertEmail({ auditLogId, requestId })).id;
    });

    const insertAttempt = (attemptNo, result = 'ERROR') =>
      query('INSERT INTO email_attempt (email_id, attempt_no, result) VALUES ($1, $2, $3)', [
        emailId,
        attemptNo,
        result,
      ]);

    it('chặn (email_id, attempt_no) trùng', async () => {
      await insertAttempt(1);
      await expect(insertAttempt(1)).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
    });

    it('chặn hai lần SENDING cho cùng email; SENDING sau khi lần trước kết thúc thì được', async () => {
      await insertAttempt(1, 'SENDING');
      await expect(insertAttempt(2, 'SENDING')).rejects.toMatchObject({ code: UNIQUE_VIOLATION });
      await query("UPDATE email_attempt SET result = 'ERROR', ended_at = now() WHERE attempt_no = 1");
      await expect(insertAttempt(2, 'SENDING')).resolves.toBeTruthy();
    });

    it('chặn attempt_no = 0 và 5; result ngoài enum', async () => {
      await expect(insertAttempt(0)).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insertAttempt(5)).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insertAttempt(1, 'PENDING')).rejects.toMatchObject({ code: CHECK_VIOLATION });
      await expect(insertAttempt(4)).resolves.toBeTruthy();
    });
  });

  describe('chỉ mục', () => {
    it('có chỉ mục email_outbox (status, next_attempt_at, created_at) và audit_log theo spec', async () => {
      const { rows } = await query(
        "SELECT indexdef FROM pg_indexes WHERE tablename IN ('email_outbox', 'audit_log', 'impact_event')",
      );
      const defs = rows.map((r) => r.indexdef).join('\n');
      expect(defs).toMatch(/status, next_attempt_at, created_at/);
      expect(defs).toMatch(/request_id, occurred_at/);
      expect(defs).toMatch(/object_type, object_id, occurred_at/);
      expect(defs).toMatch(/\(correlation_id\)/);
      expect(defs).toMatch(/room_id, created_at/);
    });
  });
});
