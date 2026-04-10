import { Hono } from 'hono';
import { lookupByPhoneInputSchema } from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { createDb } from '../../lib/db.js';
import { createCustomersRepo } from './repo.js';
import { findByPhoneService } from './service.js';

export const customersRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

customersRoutes.use('*', requireAuth);

customersRoutes.get('/by-phone', async (c) => {
  const phoneRaw = c.req.query('phone');
  if (!phoneRaw) return c.json({ error: { code: 'bad_request', message: 'phone required' } }, 400);
  const { phone } = lookupByPhoneInputSchema.parse({ phone: phoneRaw });
  const repo = createCustomersRepo(createDb(c.env.DB));
  const result = await findByPhoneService({ repo }, phone);
  return c.json(result);
});
