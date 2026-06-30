import { Hono } from 'hono';
import { z } from 'zod';
import {
  createLeadInputSchema,
  updateLeadInfoInputSchema,
  assignLeadInputSchema,
  changeStatusInputSchema,
  changePriorityInputSchema,
  addNoteInputSchema,
  listLeadsQuerySchema,
  closePurchaseInputSchema,
  leadStatusSchema,
} from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth, getUser } from '../../middleware/requireAuth.js';
import { createDb } from '../../lib/db.js';
import { createLeadsRepo } from './repo.js';
import { createCustomersRepo } from '../customers/repo.js';
import { createUsersRepo } from '../users/repo.js';
import { createPushService } from '../push/service.js';
import { createSender } from '../push/sender.js';
import type { Context } from 'hono';
import {
  createLeadService,
  assignLeadService,
  acceptLeadService,
  changeStatusService,
  addNoteService,
  changePriorityService,
  updateLeadInfoService,
  closePurchaseService,
  listLeadsService,
  getLeadDetailService,
} from './service.js';
import { bulkImportLeads } from './bulk.js';

export const leadsRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

leadsRoutes.use('*', requireAuth);

function deps(c: Context<{ Bindings: CloudflareBindings; Variables: RequestContext }>) {
  const db = createDb(c.env.DB);
  // Push fan-out is best-effort; if VAPID isn't configured (e.g., tests), skip the channel entirely.
  const pushService = c.env.VAPID_PUBLIC_KEY
    ? createPushService({
        db,
        sender: createSender({
          vapidPublicKey: c.env.VAPID_PUBLIC_KEY,
          vapidPrivateKey: c.env.VAPID_PRIVATE_KEY,
          vapidSubject: c.env.VAPID_SUBJECT,
        }),
      })
    : undefined;
  // c.executionCtx throws when running outside a Workers runtime (e.g., unit tests).
  let executionCtx: { waitUntil(p: Promise<unknown>): void } | undefined;
  try {
    executionCtx = c.executionCtx;
  } catch {
    /* not available in tests */
  }
  return {
    db,
    leadsRepo: createLeadsRepo(db),
    customersRepo: createCustomersRepo(db),
    usersRepo: createUsersRepo(db),
    appUrl: c.env.APP_URL,
    pushService,
    executionCtx,
  };
}

leadsRoutes.get('/', async (c) => {
  const actor = getUser(c as any);
  const query = listLeadsQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const { rows, total } = await listLeadsService(deps(c), actor, query);
  return c.json({ leads: rows, pagination: { page: query.page, pageSize: query.pageSize, total } });
});

leadsRoutes.post('/', async (c) => {
  const actor = getUser(c as any);
  const input = createLeadInputSchema.parse(await c.req.json());
  const result = await createLeadService(deps(c), actor, input);
  return c.json(result, 201);
});

const importRowSchema = z.object({
  phone: z.string(),
  fullName: z.string().nullable().optional(),
  area: z.string().nullable().optional(),
  sourceId: z.string().nullable().optional(),
  priority: z.enum(['hot', 'warm', 'cold']).nullable().optional(),
  adminNote: z.string().nullable().optional(),
  saleNote: z.string().nullable().optional(),
  assignToSaleId: z.string().nullable().optional(),
  status: leadStatusSchema.nullable().optional(),
  receivedAt: z.number().int().positive().nullable().optional(),
  coordinatorName: z.string().nullable().optional(),
  vehicleNote: z.string().nullable().optional(),
  vehicleModelIds: z.array(z.string()).nullable().optional(),
  assignedMktId: z.string().nullable().optional(),
  shift: z.enum(['day', 'night']).nullable().optional(),
});

const bulkImportSchema = z.object({
  rows: z.array(importRowSchema).min(1).max(500),
});

leadsRoutes.post('/bulk-import', async (c) => {
  const actor = getUser(c as any);
  const { rows } = bulkImportSchema.parse(await c.req.json());
  const db = createDb(c.env.DB);
  const result = await bulkImportLeads(db, actor, rows);
  return c.json(result);
});

leadsRoutes.get('/:id', async (c) => {
  const actor = getUser(c as any);
  const detail = await getLeadDetailService(deps(c), actor, c.req.param('id'));
  return c.json(detail);
});

leadsRoutes.patch('/:id', async (c) => {
  const actor = getUser(c as any);
  const input = updateLeadInfoInputSchema.parse(await c.req.json());
  await updateLeadInfoService(deps(c), actor, c.req.param('id'), input);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/assign', async (c) => {
  const actor = getUser(c as any);
  const { saleId } = assignLeadInputSchema.parse(await c.req.json());
  await assignLeadService(deps(c), actor, c.req.param('id'), saleId);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/accept', async (c) => {
  const actor = getUser(c as any);
  await acceptLeadService(deps(c), actor, c.req.param('id'));
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/status', async (c) => {
  const actor = getUser(c as any);
  const { status, note } = changeStatusInputSchema.parse(await c.req.json());
  await changeStatusService(deps(c), actor, c.req.param('id'), status, note ?? null);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/priority', async (c) => {
  const actor = getUser(c as any);
  const { priority } = changePriorityInputSchema.parse(await c.req.json());
  await changePriorityService(deps(c), actor, c.req.param('id'), priority);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/note', async (c) => {
  const actor = getUser(c as any);
  const { content, type } = addNoteInputSchema.parse(await c.req.json());
  await addNoteService(deps(c), actor, c.req.param('id'), content, type);
  return c.json({ ok: true });
});

leadsRoutes.post('/:id/close-purchase', async (c) => {
  const actor = getUser(c as any);
  const input = closePurchaseInputSchema.parse(await c.req.json());
  const lead = await closePurchaseService(deps(c), actor, c.req.param('id'), input);
  return c.json({ lead });
});

leadsRoutes.get('/:id/activities', async (c) => {
  const actor = getUser(c as any);
  const detail = await getLeadDetailService(deps(c), actor, c.req.param('id'));
  return c.json({ activities: detail.activities });
});
