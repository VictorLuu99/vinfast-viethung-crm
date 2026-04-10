import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth, getUser } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { leadSources, vehicleModels, systemSettings } from '@crm/db';
import { eq } from 'drizzle-orm';

export const catalogRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

catalogRoutes.use('*', requireAuth);

// Lead sources
catalogRoutes.get('/lead-sources', async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.select().from(leadSources);
  return c.json({ sources: rows });
});

// Vehicle models
catalogRoutes.get('/vehicle-models', async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.select().from(vehicleModels);
  return c.json({ models: rows });
});

// System settings (SuperAdmin only for write)
catalogRoutes.get('/settings', requireRole('super_admin'), async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.select().from(systemSettings);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return c.json({ settings: map });
});

catalogRoutes.patch('/settings', requireRole('super_admin'), async (c) => {
  const body = z.record(z.string(), z.string()).parse(await c.req.json());
  const db = createDb(c.env.DB);
  const now = Date.now();
  for (const [key, value] of Object.entries(body)) {
    await db
      .insert(systemSettings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: now } });
  }
  return c.json({ ok: true });
});
