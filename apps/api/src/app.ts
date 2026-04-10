import { Hono } from 'hono';
import type { CloudflareBindings, RequestContext } from './env.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/logger.js';

export function createApp() {
  const app = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

  app.use('*', errorHandler);
  app.use('*', requestLogger);

  app.get('/api/v1/health', (c) => c.json({ ok: true, ts: Date.now() }));

  // Modules will be mounted here in later phases.

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Route not found' } }, 404));

  return app;
}
