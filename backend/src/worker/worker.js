import { randomUUID } from 'node:crypto';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createClock } from '../common/clock.js';
import * as db from '../config/db.js';
import { loadConfig } from '../config/env.js';
import { createServices } from '../modules/notifications/module.js';

const defaultDir = fileURLToPath(new URL('./tasks/', import.meta.url));

async function discover(tasksDir) {
  const files = await readdir(tasksDir, { withFileTypes: true });
  return files.filter(file => file.isFile() && file.name.endsWith('.js')).map(file => ({
    name: path.basename(file.name, '.js'),
    url: pathToFileURL(path.join(tasksDir, file.name)).href,
  }));
}

export function runWorker({ ctx, tasksDir = defaultDir, intervalMs = 30000 }) {
  const logger = ctx.logger ?? console;
  let tasks;
  let running;
  let stopped = false;

  async function execute() {
    tasks ??= await discover(tasksDir);
    const results = await Promise.allSettled(tasks.map(async task => {
      const mod = await import(task.url);
      task.name = mod.name ?? task.name;
      await mod.run(ctx);
    }));
    results.forEach((result, index) => {
      if (result.status === 'rejected') logger.error({ task: tasks[index].name, error: result.reason });
    });
  }

  async function tick() {
    if (running || stopped) return;
    try {
      running = execute();
      await running;
    } catch (error) {
      logger.error({ task: 'worker', error });
    } finally {
      running = undefined;
    }
  }

  const timer = setInterval(tick, intervalMs);
  function stop() {
    stopped = true;
    clearInterval(timer);
    return running;
  }
  return { tick, stop };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const ctx = { db, config: loadConfig(process.env), clock: createClock(), workerId: randomUUID() };
  ctx.services = { notifications: createServices(ctx) };
  const worker = runWorker({ ctx });
  async function shutdown() {
    await worker.stop();
    await db.pool.end();
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
  await worker.tick();
}
