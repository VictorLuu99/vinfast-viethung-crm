import { Hono } from 'hono';
import { z } from 'zod';
import {
  createUserInputSchema,
  updateUserInputSchema,
  resetPasswordInputSchema,
} from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth, getUser } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { createUsersRepo } from './repo.js';
import {
  createUserService,
  updateUserService,
  resetPasswordService,
  listUsersService,
  salesWithLoadService,
} from './service.js';

const listQuerySchema = z.object({
  role: z.enum(['super_admin', 'admin', 'marketing', 'sale']).optional(),
  branchId: z.string().optional(),
  active: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
});

export const usersRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

usersRoutes.use('*', requireAuth);

usersRoutes.get('/', requireRole('super_admin', 'admin', 'marketing'), async (c) => {
  const query = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createUsersRepo(createDb(c.env.DB));
  const rows = await listUsersService({ repo }, query);
  // Strip password hash
  const stripped = rows.map(({ passwordHash: _ph, ...rest }) => rest);
  return c.json({ users: stripped });
});

usersRoutes.get('/sales-with-load', requireRole('super_admin', 'admin', 'marketing'), async (c) => {
  const repo = createUsersRepo(createDb(c.env.DB));
  const sales = await salesWithLoadService({ repo });
  return c.json({ sales });
});

usersRoutes.post('/', requireRole('super_admin', 'admin'), async (c) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const actor = getUser(c as any);
  const input = createUserInputSchema.parse(await c.req.json());
  const repo = createUsersRepo(createDb(c.env.DB));
  const row = await createUserService({ repo }, actor, input);
  const { passwordHash: _ph, ...pub } = row;
  return c.json({ user: pub }, 201);
});

usersRoutes.patch('/:id', requireRole('super_admin', 'admin'), async (c) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const actor = getUser(c as any);
  const id = c.req.param('id');
  const patch = updateUserInputSchema.parse(await c.req.json());
  const repo = createUsersRepo(createDb(c.env.DB));
  await updateUserService({ repo }, actor, id, patch);
  return c.json({ ok: true });
});

const togglePushSchema = z.object({ enabled: z.boolean() });
usersRoutes.patch('/me/push-enabled', async (c) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const actor = getUser(c as any);
  const { enabled } = togglePushSchema.parse(await c.req.json());
  const repo = createUsersRepo(createDb(c.env.DB));
  await repo.update(actor.id, { pushEnabled: enabled });
  return c.json({ ok: true });
});

usersRoutes.post('/:id/reset-password', requireRole('super_admin', 'admin'), async (c) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const actor = getUser(c as any);
  const id = c.req.param('id');
  const { newPassword } = resetPasswordInputSchema.parse(await c.req.json());
  const repo = createUsersRepo(createDb(c.env.DB));
  await resetPasswordService({ repo }, actor, id, newPassword);
  return c.json({ ok: true });
});
