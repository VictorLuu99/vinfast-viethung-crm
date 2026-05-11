import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth, getUser } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import {
  getDashboard,
  getSalesPerformance,
  getLeaderboard,
  getFollowUpNeeded,
  getStaleLeads,
  getMarketingPerformance,
} from './service.js';
import { getWorkspaceSummaryService } from './workspace.js';
import {
  revenueReportService,
  inventoryTurnoverService,
  salePerformanceService,
  tradeInReportService,
} from './extended.js';

export const reportsRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

reportsRoutes.use('*', requireAuth);

const dashboardQuery = z.object({
  branchId: z.string().optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
});

reportsRoutes.get('/dashboard', async (c) => {
  const actor = getUser(c as any);
  const query = dashboardQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await getDashboard(db, actor, query);
  return c.json(data);
});

const salesPerfQuery = z.object({
  branchId: z.string().optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
});

reportsRoutes.get('/sales-performance', async (c) => {
  const actor = getUser(c as any);
  const query = salesPerfQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await getSalesPerformance(db, actor, query);
  return c.json({ sales: data });
});

reportsRoutes.get('/leaderboard', async (c) => {
  const actor = getUser(c as any);
  const db = createDb(c.env.DB);
  const data = await getLeaderboard(db, actor);
  return c.json({ sales: data });
});

reportsRoutes.get('/follow-up-needed', async (c) => {
  const actor = getUser(c as any);
  const db = createDb(c.env.DB);
  const data = await getFollowUpNeeded(db, actor);
  return c.json(data);
});

reportsRoutes.get('/stale-leads', async (c) => {
  const actor = getUser(c as any);
  const db = createDb(c.env.DB);
  const data = await getStaleLeads(db, actor);
  return c.json(data);
});

reportsRoutes.get('/marketing-performance', async (c) => {
  const actor = getUser(c as any);
  const query = dashboardQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await getMarketingPerformance(db, actor, query);
  return c.json({ data });
});

reportsRoutes.get('/workspace-summary', async (c) => {
  const actor = getUser(c as any);
  const db = createDb(c.env.DB);
  const data = await getWorkspaceSummaryService(db, actor);
  return c.json(data);
});

const extendedQuery = z.object({
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
  branchId: z.string().optional(),
  saleId: z.string().optional(),
  groupBy: z.enum(['sale', 'branch', 'model', 'day']).optional(),
  itemType: z.string().optional(),
});

reportsRoutes.get('/revenue', async (c) => {
  const actor = getUser(c as any);
  const query = extendedQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await revenueReportService(db, actor, query);
  return c.json(data);
});

reportsRoutes.get(
  '/inventory-turnover',
  requireRole('super_admin', 'admin', 'marketing'),
  async (c) => {
    const actor = getUser(c as any);
    const query = extendedQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
    const db = createDb(c.env.DB);
    const data = await inventoryTurnoverService(db, actor, query);
    return c.json(data);
  },
);

reportsRoutes.get('/sale-performance', async (c) => {
  const actor = getUser(c as any);
  const query = extendedQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await salePerformanceService(db, actor, query);
  return c.json(data);
});

reportsRoutes.get('/trade-in', async (c) => {
  const actor = getUser(c as any);
  const query = extendedQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await tradeInReportService(db, actor, query);
  return c.json(data);
});
