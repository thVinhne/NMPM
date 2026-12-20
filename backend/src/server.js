// Import db.js trước: nó nạp .env vào process.env.
import { lockRooms, pool, query, withTransaction } from './config/db.js';
import { loadConfig } from './config/env.js';
import { createApp } from './app.js';
import { createClock } from './common/clock.js';

const config = loadConfig(process.env);
const app = await createApp({
  db: { pool, query, withTransaction, lockRooms },
  clock: createClock(),
  config,
});

const server = app.listen(config.port, () => {
  console.log(`API đang chạy tại http://localhost:${config.port}`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, () => {
    server.close(() => pool.end().finally(() => process.exit(0)));
  });
}
