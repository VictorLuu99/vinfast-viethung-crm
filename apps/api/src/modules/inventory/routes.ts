import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { createDb } from '../../lib/db.js';
import { adjustStockInputSchema, createTransferInputSchema } from '@crm/shared';
import { createInventoryRepo } from './repo.js';
import { listInventoryService, adjustStockService, transferStockService, listMovementsService, listTransfersService } from './service.js';

export const inventoryRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();
inventoryRoutes.use('*', requireAuth);

const listQuerySchema = z.object({
  branchId: z.string().optional(),
  itemType: z.enum(['vehicle_variant', 'accessory']).optional(),
  q: z.string().optional(),
  lowStockThreshold: z.coerce.number().int().nonnegative().optional(),
});

inventoryRoutes.get('/', async (c) => {
  const opts = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const items = await listInventoryService({ repo, actor }, opts);
  return c.json({ items });
});

inventoryRoutes.post('/adjust', async (c) => {
  const input = adjustStockInputSchema.parse(await c.req.json());
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const result = await adjustStockService({ repo, actor }, input);
  return c.json(result);
});

inventoryRoutes.post('/transfers', async (c) => {
  const input = createTransferInputSchema.parse(await c.req.json());
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const result = await transferStockService({ repo, actor }, input);
  return c.json({ transfer: result }, 201);
});

const movementsQuerySchema = z.object({
  itemType: z.enum(['vehicle_variant', 'accessory']).optional(),
  itemId: z.string().optional(),
  branchId: z.string().optional(),
  reason: z.string().optional(),
  dateFrom: z.coerce.number().int().optional(),
  dateTo: z.coerce.number().int().optional(),
});

inventoryRoutes.get('/movements', async (c) => {
  const opts = movementsQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const movements = await listMovementsService({ repo, actor }, opts);
  return c.json({ movements });
});

const transfersQuerySchema = z.object({
  branchId: z.string().optional(),
  dateFrom: z.coerce.number().int().optional(),
  dateTo: z.coerce.number().int().optional(),
});

inventoryRoutes.get('/transfers', async (c) => {
  const opts = transfersQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const transfers = await listTransfersService({ repo, actor }, opts);
  return c.json({ transfers });
});
