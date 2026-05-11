import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { CloudflareBindings, RequestContext } from './env.js';
import { onErrorHandler } from './middleware/errorHandler.js';
import { requestLogger } from './middleware/logger.js';
import { authRoutes } from './modules/auth/routes.js';
import { branchesRoutes } from './modules/branches/routes.js';
import { usersRoutes } from './modules/users/routes.js';
import { customersRoutes } from './modules/customers/routes.js';
import { leadsRoutes } from './modules/leads/routes.js';
import { reportsRoutes } from './modules/reports/routes.js';
import { catalogRoutes } from './modules/catalog/routes.js';
import { telegramWebhookRoutes } from './modules/telegram/webhook.js';
import { inventoryRoutes } from './modules/inventory/routes.js';
import { pricePoliciesRoutes } from './modules/price-policies/routes.js';
import { quotesRoutes } from './modules/quotes/routes.js';
import { ordersRoutes } from './modules/orders/routes.js';
import { tasksRoutes } from './modules/tasks/routes.js';
import { pushRoutes } from './modules/push/routes.js';
import { kpiRoutes } from './modules/kpi/routes.js';

export function createApp() {
  const app = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

  app.onError(onErrorHandler);
  app.use(
    '*',
    cors({
      origin: [
        'https://app.vinfastviethung.com',
        'https://crm-vfvh.pages.dev',
        'http://localhost:5173',
      ],
      credentials: true,
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type'],
    }),
  );
  app.use('*', requestLogger);

  app.get('/api/v1/health', (c) => c.json({ ok: true, ts: Date.now() }));

  app.route('/api/v1/auth', authRoutes);
  app.route('/api/v1/branches', branchesRoutes);
  app.route('/api/v1/users', usersRoutes);
  app.route('/api/v1/customers', customersRoutes);
  app.route('/api/v1/leads', leadsRoutes);
  app.route('/api/v1/reports', reportsRoutes);
  app.route('/api/v1/push', pushRoutes);
  app.route('/api/v1/telegram', telegramWebhookRoutes); // before catalog — no auth required
  app.route('/api/v1/inventory', inventoryRoutes);
  app.route('/api/v1/price-policies', pricePoliciesRoutes);
  app.route('/api/v1/quotes', quotesRoutes);
  app.route('/api/v1/orders', ordersRoutes);
  app.route('/api/v1/tasks', tasksRoutes);
  app.route('/api/v1/kpi', kpiRoutes);
  app.route('/api/v1', catalogRoutes);

  app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Route not found' } }, 404));

  return app;
}
