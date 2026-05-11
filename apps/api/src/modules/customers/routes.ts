import { Hono } from 'hono';
import { z } from 'zod';
import { lookupByPhoneInputSchema, updateCustomerInputSchema, createDocumentInputSchema, createMaintenanceInputSchema, updateMaintenanceInputSchema } from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { createCustomersRepo } from './repo.js';
import {
  findByPhoneService,
  listCustomersService,
  getCustomerService,
  updateCustomerService,
  listDocumentsService,
  createDocumentService,
  deleteDocumentService,
  listMaintenanceService,
  createMaintenanceService,
  updateMaintenanceService,
  completeMaintenanceService,
  deleteMaintenanceService,
} from './service.js';

export const customersRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

customersRoutes.use('*', requireAuth);

const listQuerySchema = z.object({
  q: z.string().optional(),
  segment: z.string().optional(),
  hasPurchased: z
    .string()
    .optional()
    .transform((v) => (v === 'true' ? true : v === 'false' ? false : undefined)),
  branchId: z.string().optional(),
});

// -------------------------------------------------------------------------
// GET /by-phone (must be before /:id)
// -------------------------------------------------------------------------
customersRoutes.get('/by-phone', async (c) => {
  const phoneRaw = c.req.query('phone');
  if (!phoneRaw) return c.json({ error: { code: 'bad_request', message: 'phone required' } }, 400);
  const { phone } = lookupByPhoneInputSchema.parse({ phone: phoneRaw });
  const repo = createCustomersRepo(createDb(c.env.DB));
  const result = await findByPhoneService({ repo }, phone);
  return c.json(result);
});

// -------------------------------------------------------------------------
// GET / — list customers
// -------------------------------------------------------------------------
customersRoutes.get('/', async (c) => {
  const query = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const repo = createCustomersRepo(db);
  const actor = c.get('user')!;
  const customers = await listCustomersService(
    { repo, actor, db },
    {
      q: query.q,
      segment: query.segment,
      hasPurchased: query.hasPurchased,
      branchId: query.branchId,
    },
  );
  return c.json({ customers });
});

// -------------------------------------------------------------------------
// GET /:id — get customer with sub-resources
// -------------------------------------------------------------------------
customersRoutes.get('/:id', async (c) => {
  const db = createDb(c.env.DB);
  const repo = createCustomersRepo(db);
  const actor = c.get('user')!;
  const result = await getCustomerService({ repo, actor, db }, c.req.param('id'));
  return c.json(result);
});

// -------------------------------------------------------------------------
// PATCH /:id — update customer
// -------------------------------------------------------------------------
customersRoutes.patch(
  '/:id',
  requireRole('super_admin', 'admin', 'sale'),
  async (c) => {
    const input = updateCustomerInputSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);
    const repo = createCustomersRepo(db);
    const actor = c.get('user')!;
    const customer = await updateCustomerService({ repo, actor, db }, c.req.param('id'), input);
    return c.json({ customer });
  },
);

// -------------------------------------------------------------------------
// Documents sub-routes: /:id/documents
// -------------------------------------------------------------------------
customersRoutes.get('/:id/documents', async (c) => {
  const db = createDb(c.env.DB);
  const repo = createCustomersRepo(db);
  const actor = c.get('user')!;
  const documents = await listDocumentsService({ repo, actor, db }, c.req.param('id'));
  return c.json({ documents });
});

customersRoutes.post(
  '/:id/documents',
  requireRole('super_admin', 'admin', 'sale'),
  async (c) => {
    const input = createDocumentInputSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);
    const repo = createCustomersRepo(db);
    const actor = c.get('user')!;
    const document = await createDocumentService({ repo, actor, db }, c.req.param('id'), input);
    return c.json({ document }, 201);
  },
);

customersRoutes.delete(
  '/:id/documents/:docId',
  async (c) => {
    const db = createDb(c.env.DB);
    const repo = createCustomersRepo(db);
    const actor = c.get('user')!;
    await deleteDocumentService({ repo, actor, db }, c.req.param('id'), c.req.param('docId'));
    return c.json({ ok: true });
  },
);

// -------------------------------------------------------------------------
// Maintenance sub-routes: /:id/maintenance
// -------------------------------------------------------------------------
customersRoutes.get('/:id/maintenance', async (c) => {
  const db = createDb(c.env.DB);
  const repo = createCustomersRepo(db);
  const actor = c.get('user')!;
  const maintenance = await listMaintenanceService({ repo, actor, db }, c.req.param('id'));
  return c.json({ maintenance });
});

customersRoutes.post(
  '/:id/maintenance',
  requireRole('super_admin', 'admin', 'sale'),
  async (c) => {
    const input = createMaintenanceInputSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);
    const repo = createCustomersRepo(db);
    const actor = c.get('user')!;
    const entry = await createMaintenanceService({ repo, actor, db }, c.req.param('id'), input);
    return c.json({ maintenance: entry }, 201);
  },
);

customersRoutes.patch(
  '/:id/maintenance/:mId',
  requireRole('super_admin', 'admin', 'sale'),
  async (c) => {
    const input = updateMaintenanceInputSchema.parse(await c.req.json());
    const db = createDb(c.env.DB);
    const repo = createCustomersRepo(db);
    const actor = c.get('user')!;
    const entry = await updateMaintenanceService(
      { repo, actor, db },
      c.req.param('id'),
      c.req.param('mId'),
      input,
    );
    return c.json({ maintenance: entry });
  },
);

customersRoutes.post(
  '/:id/maintenance/:mId/complete',
  requireRole('super_admin', 'admin', 'sale'),
  async (c) => {
    const db = createDb(c.env.DB);
    const repo = createCustomersRepo(db);
    const actor = c.get('user')!;
    const entry = await completeMaintenanceService(
      { repo, actor, db },
      c.req.param('id'),
      c.req.param('mId'),
    );
    return c.json({ maintenance: entry });
  },
);

customersRoutes.delete(
  '/:id/maintenance/:mId',
  async (c) => {
    const db = createDb(c.env.DB);
    const repo = createCustomersRepo(db);
    const actor = c.get('user')!;
    await deleteMaintenanceService(
      { repo, actor, db },
      c.req.param('id'),
      c.req.param('mId'),
    );
    return c.json({ ok: true });
  },
);
