import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { createQuoteInputSchema, updateQuoteInputSchema } from '@crm/shared';
import { createQuotesRepo } from './repo.js';
import { createPricePoliciesRepo } from '../price-policies/repo.js';
import { createOrdersRepo } from '../orders/repo.js';
import { createInventoryRepo } from '../inventory/repo.js';
import {
  listQuotesService,
  getQuoteService,
  createQuoteService,
  updateQuoteService,
  transitionQuoteService,
  deleteQuoteService,
} from './service.js';
import { convertQuoteToOrderService } from '../orders/service.js';

export const quotesRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();
quotesRoutes.use('*', requireAuth);

const listQuerySchema = z.object({
  leadId: z.string().optional(),
  status: z.string().optional(),
  branchId: z.string().optional(),
});

function buildDeps(env: CloudflareBindings, actor: any) {
  const db = createDb(env.DB);
  return {
    repo: createQuotesRepo(db),
    policiesRepo: createPricePoliciesRepo(db),
    db,
    actor,
  };
}

function buildOrdersDeps(env: CloudflareBindings, actor: any) {
  const db = createDb(env.DB);
  return {
    repo: createOrdersRepo(db),
    quotesRepo: createQuotesRepo(db),
    inventoryRepo: createInventoryRepo(db),
    policiesRepo: createPricePoliciesRepo(db),
    db,
    actor,
  };
}

quotesRoutes.get('/', async (c) => {
  const opts = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const deps = buildDeps(c.env, c.get('user')!);
  const list = await listQuotesService(deps, opts);
  return c.json({ quotes: list });
});

quotesRoutes.get('/:id', async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const quote = await getQuoteService(deps, c.req.param('id'));
  return c.json({ quote });
});

quotesRoutes.post('/', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = createQuoteInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const quote = await createQuoteService(deps, input);
  return c.json({ quote }, 201);
});

quotesRoutes.patch('/:id', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = updateQuoteInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const quote = await updateQuoteService(deps, c.req.param('id'), input);
  return c.json({ quote });
});

quotesRoutes.post('/:id/send', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const quote = await transitionQuoteService(deps, c.req.param('id'), 'sent');
  return c.json({ quote });
});

quotesRoutes.post('/:id/accept', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const quote = await transitionQuoteService(deps, c.req.param('id'), 'accepted');
  return c.json({ quote });
});

quotesRoutes.post('/:id/reject', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const quote = await transitionQuoteService(deps, c.req.param('id'), 'rejected');
  return c.json({ quote });
});

quotesRoutes.delete('/:id', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const result = await deleteQuoteService(deps, c.req.param('id'));
  return c.json(result);
});

quotesRoutes.post('/:id/convert-to-order', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildOrdersDeps(c.env, c.get('user')!);
  const order = await convertQuoteToOrderService(deps, c.req.param('id'));
  return c.json({ order }, 201);
});
