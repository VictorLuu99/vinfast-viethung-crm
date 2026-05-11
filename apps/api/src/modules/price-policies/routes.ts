import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { createPolicyInputSchema, updatePolicyInputSchema } from '@crm/shared';
import { createPricePoliciesRepo } from './repo.js';
import {
  listPoliciesService,
  getPolicyDetailService,
  createPolicyService,
  updatePolicyService,
  deletePolicyService,
  listApplicableService,
} from './service.js';

export const pricePoliciesRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();
pricePoliciesRoutes.use('*', requireAuth);

const listQuerySchema = z.object({
  kind: z.string().optional(),
  active: z
    .string()
    .optional()
    .transform((v) => (v === undefined ? undefined : v === 'true')),
  branchId: z.string().optional(),
});

pricePoliciesRoutes.get('/', async (c) => {
  const opts = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createPricePoliciesRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const policies = await listPoliciesService({ repo, actor }, opts);
  return c.json({ policies });
});

const applicableQuerySchema = z.object({
  variantId: z.string().min(1),
  branchId: z.string().min(1),
  at: z.coerce.number().int().optional(),
});

// IMPORTANT: /applicable MUST come before /:id to prevent route conflict
pricePoliciesRoutes.get('/applicable', async (c) => {
  const opts = applicableQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createPricePoliciesRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const policies = await listApplicableService({ repo, actor }, opts);
  return c.json({ policies });
});

pricePoliciesRoutes.get('/:id', async (c) => {
  const repo = createPricePoliciesRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const policy = await getPolicyDetailService({ repo, actor }, c.req.param('id'));
  return c.json({ policy });
});

pricePoliciesRoutes.post('/', requireRole('super_admin', 'admin'), async (c) => {
  const input = createPolicyInputSchema.parse(await c.req.json());
  const repo = createPricePoliciesRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const policy = await createPolicyService({ repo, actor }, input);
  return c.json({ policy }, 201);
});

pricePoliciesRoutes.patch('/:id', requireRole('super_admin', 'admin'), async (c) => {
  const input = updatePolicyInputSchema.parse(await c.req.json());
  const repo = createPricePoliciesRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const policy = await updatePolicyService({ repo, actor }, c.req.param('id'), input);
  return c.json({ policy });
});

pricePoliciesRoutes.delete('/:id', requireRole('super_admin', 'admin'), async (c) => {
  const repo = createPricePoliciesRepo(createDb(c.env.DB));
  const actor = c.get('user')!;
  const result = await deletePolicyService({ repo, actor }, c.req.param('id'));
  return c.json(result);
});
