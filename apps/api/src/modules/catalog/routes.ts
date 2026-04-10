import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { leadSources, systemSettings } from '@crm/db';
import { createCatalogRepo } from './repo.js';
import {
  createVehicleModelInputSchema,
  updateVehicleModelInputSchema,
} from '@crm/shared';
import {
  listVehicleModelsService,
  createVehicleModelService,
  updateVehicleModelService,
  toggleVehicleModelActiveService,
} from './service.js';

export const catalogRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

catalogRoutes.use('*', requireAuth);

// Lead sources
catalogRoutes.get('/lead-sources', async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.select().from(leadSources);
  return c.json({ sources: rows });
});

// Vehicle models — list
catalogRoutes.get('/vehicle-models', async (c) => {
  const repo = createCatalogRepo(createDb(c.env.DB));
  const rows = await listVehicleModelsService({ repo });
  return c.json({ models: rows });
});

// Vehicle models — create (admin only)
catalogRoutes.post('/vehicle-models', requireRole('super_admin', 'admin'), async (c) => {
  const input = createVehicleModelInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  const row = await createVehicleModelService({ repo }, input);
  return c.json({ model: row }, 201);
});

// Vehicle models — update (admin only)
catalogRoutes.patch('/vehicle-models/:id', requireRole('super_admin', 'admin'), async (c) => {
  const id = c.req.param('id');
  const input = updateVehicleModelInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  await updateVehicleModelService({ repo }, id, input);
  return c.json({ ok: true });
});

// Vehicle models — toggle active (admin only)
catalogRoutes.patch('/vehicle-models/:id/toggle-active', requireRole('super_admin', 'admin'), async (c) => {
  const id = c.req.param('id');
  const repo = createCatalogRepo(createDb(c.env.DB));
  const result = await toggleVehicleModelActiveService({ repo }, id);
  return c.json(result);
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
