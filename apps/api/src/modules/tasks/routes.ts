import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { createTaskInputSchema, updateTaskInputSchema, taskListFilterSchema } from '@crm/shared';
import { createTasksRepo } from './repo.js';
import {
  listTasksService,
  getTaskService,
  createTaskService,
  updateTaskService,
  completeTaskService,
  cancelTaskService,
  deleteTaskService,
} from './service.js';

export const tasksRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();
tasksRoutes.use('*', requireAuth);

const listQuerySchema = z.object({
  filter: taskListFilterSchema.optional(),
  assignedTo: z.string().optional(),
  status: z.string().optional(),
  type: z.string().optional(),
  branchId: z.string().optional(),
  relatedLeadId: z.string().optional(),
  relatedOrderId: z.string().optional(),
});

function buildDeps(env: CloudflareBindings, actor: any) {
  const db = createDb(env.DB);
  return {
    repo: createTasksRepo(db),
    db,
    actor,
  };
}

tasksRoutes.get('/', async (c) => {
  const opts = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const deps = buildDeps(c.env, c.get('user')!);
  const taskList = await listTasksService(deps, opts);
  return c.json({ tasks: taskList });
});

tasksRoutes.get('/:id', async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const task = await getTaskService(deps, c.req.param('id'));
  return c.json({ task });
});

tasksRoutes.post('/', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = createTaskInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const task = await createTaskService(deps, input);
  return c.json({ task }, 201);
});

tasksRoutes.patch('/:id', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = updateTaskInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const task = await updateTaskService(deps, c.req.param('id'), input);
  return c.json({ task });
});

tasksRoutes.post('/:id/done', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const task = await completeTaskService(deps, c.req.param('id'));
  return c.json({ task });
});

tasksRoutes.post('/:id/cancel', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const task = await cancelTaskService(deps, c.req.param('id'));
  return c.json({ task });
});

tasksRoutes.delete('/:id', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  await deleteTaskService(deps, c.req.param('id'));
  return c.json({ ok: true });
});
