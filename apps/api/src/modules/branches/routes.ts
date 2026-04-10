import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { createBranchesRepo } from './repo.js';
import { listBranchesService, createBranchService, updateBranchService } from './service.js';

const createInput = z.object({
  code: z.string().min(2).max(10),
  name: z.string().min(1).max(100),
  address: z.string().max(200).nullable().optional(),
  telegramGroupId: z.string().nullable().optional(),
});

const updateInput = z.object({
  name: z.string().min(1).max(100).optional(),
  address: z.string().max(200).nullable().optional(),
  telegramGroupId: z.string().nullable().optional(),
  telegramTopicId: z.number().int().nullable().optional(),
  active: z.boolean().optional(),
});

export const branchesRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

branchesRoutes.get('/', requireAuth, async (c) => {
  const repo = createBranchesRepo(createDb(c.env.DB));
  const rows = await listBranchesService({ repo });
  return c.json({ branches: rows });
});

branchesRoutes.post('/', requireAuth, requireRole('super_admin'), async (c) => {
  const input = createInput.parse(await c.req.json());
  const repo = createBranchesRepo(createDb(c.env.DB));
  const row = await createBranchService({ repo }, input);
  return c.json({ branch: row }, 201);
});

branchesRoutes.patch('/:id', requireAuth, requireRole('super_admin'), async (c) => {
  const id = c.req.param('id');
  const input = updateInput.parse(await c.req.json());
  const repo = createBranchesRepo(createDb(c.env.DB));
  await updateBranchService({ repo }, id, input);
  return c.json({ ok: true });
});
