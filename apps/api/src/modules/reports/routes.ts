import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth, getUser } from '../../middleware/requireAuth.js';
import { createDb } from '../../lib/db.js';
import {
  getDashboard,
  getSalesPerformance,
  getLeaderboard,
  getFollowUpNeeded,
  getStaleLeads,
  getMarketingPerformance,
} from './service.js';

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
