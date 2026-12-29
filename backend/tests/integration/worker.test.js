import { fileURLToPath } from 'node:url';
import { afterEach, expect, it, vi } from 'vitest';
import { runWorker } from '../../src/worker/worker.js';

const tasksDir = fileURLToPath(new URL('./fixtures/worker/', import.meta.url));
afterEach(() => vi.useRealTimers());

it('runs tasks concurrently, isolates failures, skips overlapping ticks and stops the timer', async () => {
  vi.useFakeTimers();
  let ready;
  let expired;
  const started = new Promise(resolve => { ready = resolve; });
  const expiry = new Promise(resolve => { expired = resolve; });
  const ctx = {
    started: vi.fn(ready), finished: vi.fn(), expire: vi.fn(expired), logger: { error: vi.fn() },
  };
  const worker = runWorker({ ctx, tasksDir });
  try {
    const first = worker.tick();
    await Promise.all([started, expiry]);
    expect(ctx.expire).toHaveBeenCalledOnce();
    expect(ctx.finished).not.toHaveBeenCalled();
    await worker.tick();
    expect(ctx.started).toHaveBeenCalledOnce();
    await vi.advanceTimersByTimeAsync(5000);
    await first;
    expect(ctx.finished).toHaveBeenCalledOnce();
    expect(ctx.logger.error).toHaveBeenCalledWith(expect.objectContaining({ task: 'broken' }));
    await vi.advanceTimersByTimeAsync(25000);
    await vi.waitFor(() => expect(ctx.expire).toHaveBeenCalledTimes(2));
    await vi.advanceTimersByTimeAsync(5000);
    worker.stop();
    await vi.advanceTimersByTimeAsync(60000);
    expect(ctx.expire).toHaveBeenCalledTimes(2);
  } finally {
    worker.stop();
  }
});

it('discovers the real email task and passes the worker identity', async () => {
  const processDueEmails = vi.fn();
  const ctx = { workerId: 'worker-7', services: { notifications: { processDueEmails } } };
  const worker = runWorker({ ctx });
  try {
    await worker.tick();
    expect(processDueEmails).toHaveBeenCalledWith({ workerId: 'worker-7' });
  } finally {
    worker.stop();
  }
});
