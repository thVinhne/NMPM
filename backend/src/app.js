import { fileURLToPath } from 'node:url';
import cookieParser from 'cookie-parser';
import express from 'express';
import { loadModules } from './container.js';
import { createErrorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestContext } from './middleware/request-context.js';
import { validate } from './middleware/validate.js';
import { createAuth } from './middleware/auth.js';
import * as audit from './common/audit.js';

const DEFAULT_MODULES_DIR = fileURLToPath(new URL('./modules/', import.meta.url));

export async function createApp({
  db,
  clock,
  config,
  modulesDir = DEFAULT_MODULES_DIR,
  logger = console,
}) {
  const app = express();
  app.disable('x-powered-by');
  app.use(requestContext);
  app.use(express.json());
  app.use(cookieParser());

  const middleware = { validate, ...createAuth({ db, clock, config }) };
  const ctx = { db, clock, config, audit, middleware, services: {} };
  const { routers } = await loadModules(ctx, modulesDir);
  for (const router of routers) app.use('/api', router);

  app.use(notFoundHandler);
  app.use(createErrorHandler({ logger }));
  return app;
}
