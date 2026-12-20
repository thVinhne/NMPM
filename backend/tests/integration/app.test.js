import { fileURLToPath } from 'node:url';
import request from 'supertest';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createClock } from '../../src/common/clock.js';
import { loadConfig } from '../../src/config/env.js';

const modulesDir = fileURLToPath(new URL('./fixtures/probe-modules/', import.meta.url));

describe('createApp', () => {
  let app;
  const logger = { error: vi.fn(), info: vi.fn() };

  beforeAll(async () => {
    app = await createApp({
      db: {},
      clock: createClock(),
      config: loadConfig({ DATABASE_URL: 'x' }),
      modulesDir,
      logger,
    });
  });

  it('AppError trả đúng mã HTTP và body lỗi chuẩn', async () => {
    const res = await request(app).get('/api/probe/app-error');
    expect(res.status).toBe(403);
    expect(res.body).toEqual({
      error: { code: 'FORBIDDEN', message: 'x', correlationId: expect.any(String) },
    });
    expect(res.body.error.correlationId).toBe(res.headers['x-correlation-id']);
  });

  it('đường dẫn không có trả 404 NOT_FOUND', async () => {
    const res = await request(app).get('/api/khong-ton-tai');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
    expect(res.body.error.correlationId).toEqual(expect.any(String));
  });

  it('lỗi Zod trả 400 VALIDATION_ERROR với details.fields', async () => {
    const res = await request(app).post('/api/probe/validate').send({ password: 'x' });
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
    expect(res.body.error.details.fields).toEqual([
      { path: 'password', message: 'Mật khẩu tối thiểu 8 ký tự' },
    ]);
  });

  it('body hợp lệ đi qua validate', async () => {
    const res = await request(app).post('/api/probe/validate').send({ password: 'Abc@12345' });
    expect(res.status).toBe(200);
  });

  it('lỗi lạ trả 500 INTERNAL_ERROR, không lộ stack, có ghi log kèm correlationId', async () => {
    logger.error.mockClear();
    const res = await request(app).get('/api/probe/boom');
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL_ERROR');
    expect(JSON.stringify(res.body)).not.toMatch(/secret internal detail|at .*\.js|stack/);
    expect(logger.error).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(logger.error.mock.calls[0])).toContain(res.body.error.correlationId);
  });

  it('trả lại đúng header x-correlation-id do client gửi lên', async () => {
    const res = await request(app).get('/api/khong-ton-tai').set('x-correlation-id', 'abc-123');
    expect(res.headers['x-correlation-id']).toBe('abc-123');
    expect(res.body.error.correlationId).toBe('abc-123');
  });

  it('JSON sai cú pháp trả 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/probe/validate')
      .set('content-type', 'application/json')
      .send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });
});
