import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { createKpiTargetInputSchema, updateKpiTargetInputSchema } from '@crm/shared';
import { createKpiRepo } from './repo.js';
import {
  listTargetsService,
  createTargetService,
  updateTargetService,
  deleteTargetService,
  getProgressService,
} from './service.js';

export const kpiRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();
kpiRoutes.use('*', requireAuth);

const listQuerySchema = z.object({
  period: z.string().optional(),
  scope: z.string().optional(),
  scopeId: z.string().optional(),
});

function buildDeps(env: CloudflareBindings, actor: any) {
  const db = createDb(env.DB);
  return { repo: createKpiRepo(db), db, actor };
}

// GET /api/v1/kpi/targets
kpiRoutes.get('/targets', async (c) => {
  const opts = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const deps = buildDeps(c.env, c.get('user')!);
  const targets = await listTargetsService(deps, opts);
  return c.json({ targets });
});

// POST /api/v1/kpi/targets
kpiRoutes.post('/targets', requireRole('super_admin', 'admin'), async (c) => {
  const input = createKpiTargetInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const target = await createTargetService(deps, input);
  return c.json({ target }, 201);
});

// PATCH /api/v1/kpi/targets/:id
kpiRoutes.patch('/targets/:id', requireRole('super_admin', 'admin'), async (c) => {
  const input = updateKpiTargetInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const target = await updateTargetService(deps, c.req.param('id'), input);
  return c.json({ target });
});

// DELETE /api/v1/kpi/targets/:id
kpiRoutes.delete('/targets/:id', requireRole('super_admin', 'admin'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  await deleteTargetService(deps, c.req.param('id'));
  return c.json({ ok: true });
});

// GET /api/v1/kpi/progress
kpiRoutes.get('/progress', async (c) => {
  const opts = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const deps = buildDeps(c.env, c.get('user')!);
  const progress = await getProgressService(deps, opts);
  return c.json({ progress });
});
