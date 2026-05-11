import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import {
  createOrderInputSchema,
  updateOrderInputSchema,
  depositInputSchema,
  deliverInputSchema,
  cancelInputSchema,
} from '@crm/shared';
import { createOrdersRepo } from './repo.js';
import { createQuotesRepo } from '../quotes/repo.js';
import { createInventoryRepo } from '../inventory/repo.js';
import { createPricePoliciesRepo } from '../price-policies/repo.js';
import {
  listOrdersService,
  getOrderService,
  createOrderService,
  updateOrderService,
  depositOrderService,
  deliverOrderService,
  completeOrderService,
  cancelOrderService,
} from './service.js';

export const ordersRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();
ordersRoutes.use('*', requireAuth);

const listQuerySchema = z.object({
  leadId: z.string().optional(),
  status: z.string().optional(),
  branchId: z.string().optional(),
  saleId: z.string().optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
});

function buildDeps(env: CloudflareBindings, actor: any) {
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

ordersRoutes.get('/', async (c) => {
  const opts = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const deps = buildDeps(c.env, c.get('user')!);
  const list = await listOrdersService(deps, opts);
  return c.json({ orders: list });
});

ordersRoutes.get('/:id', async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const order = await getOrderService(deps, c.req.param('id'));
  return c.json({ order });
});

ordersRoutes.post('/', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = createOrderInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const order = await createOrderService(deps, input);
  return c.json({ order }, 201);
});

ordersRoutes.patch('/:id', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = updateOrderInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const order = await updateOrderService(deps, c.req.param('id'), input);
  return c.json({ order });
});

ordersRoutes.post('/:id/deposit', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = depositInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const order = await depositOrderService(deps, c.req.param('id'), input);
  return c.json({ order });
});

ordersRoutes.post('/:id/deliver', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = deliverInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const order = await deliverOrderService(deps, c.req.param('id'), input);
  return c.json({ order });
});

ordersRoutes.post('/:id/complete', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const deps = buildDeps(c.env, c.get('user')!);
  const order = await completeOrderService(deps, c.req.param('id'));
  return c.json({ order });
});

ordersRoutes.post('/:id/cancel', requireRole('super_admin', 'admin', 'sale'), async (c) => {
  const input = cancelInputSchema.parse(await c.req.json());
  const deps = buildDeps(c.env, c.get('user')!);
  const order = await cancelOrderService(deps, c.req.param('id'), input);
  return c.json({ order });
});
