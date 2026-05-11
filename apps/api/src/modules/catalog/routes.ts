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
  createVariantInputSchema,
  updateVariantInputSchema,
  createAccessoryInputSchema,
  updateAccessoryInputSchema,
} from '@crm/shared';
import {
  listVehicleModelsService,
  createVehicleModelService,
  updateVehicleModelService,
  toggleVehicleModelActiveService,
  listVehicleModelsWithVariantsService,
  createVariantService,
  updateVariantService,
  deleteVariantService,
  listAccessoriesService,
  createAccessoryService,
  updateAccessoryService,
  deleteAccessoryService,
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
  const include = c.req.query('include');
  const repo = createCatalogRepo(createDb(c.env.DB));
  if (include === 'variants') {
    const rows = await listVehicleModelsWithVariantsService({ repo });
    return c.json({ models: rows });
  }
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

// Vehicle variants — list by model
catalogRoutes.get('/vehicle-models/:id/variants', async (c) => {
  const repo = createCatalogRepo(createDb(c.env.DB));
  const rows = await repo.listVariantsByModel(c.req.param('id'));
  return c.json({ variants: rows });
});

// Vehicle variants — create (admin only)
catalogRoutes.post('/vehicle-models/:id/variants', requireRole('super_admin', 'admin'), async (c) => {
  const input = createVariantInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  const row = await createVariantService({ repo }, c.req.param('id'), input);
  return c.json({ variant: row }, 201);
});

// Vehicle variants — update (admin only)
catalogRoutes.patch('/variants/:id', requireRole('super_admin', 'admin'), async (c) => {
  const input = updateVariantInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  await updateVariantService({ repo }, c.req.param('id'), input);
  return c.json({ ok: true });
});

// Vehicle variants — delete / deactivate (admin only)
catalogRoutes.delete('/variants/:id', requireRole('super_admin', 'admin'), async (c) => {
  const repo = createCatalogRepo(createDb(c.env.DB));
  const result = await deleteVariantService({ repo }, c.req.param('id'));
  return c.json(result);
});

// Accessories — list
catalogRoutes.get('/accessories', async (c) => {
  const active = c.req.query('active');
  const q = c.req.query('q') ?? undefined;
  const repo = createCatalogRepo(createDb(c.env.DB));
  const rows = await listAccessoriesService(
    { repo },
    { active: active === undefined ? undefined : active === 'true', q },
  );
  return c.json({ accessories: rows });
});

// Accessories — create (admin only)
catalogRoutes.post('/accessories', requireRole('super_admin', 'admin'), async (c) => {
  const input = createAccessoryInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  const row = await createAccessoryService({ repo }, input);
  return c.json({ accessory: row }, 201);
});

// Accessories — update (admin only)
catalogRoutes.patch('/accessories/:id', requireRole('super_admin', 'admin'), async (c) => {
  const input = updateAccessoryInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  await updateAccessoryService({ repo }, c.req.param('id'), input);
  return c.json({ ok: true });
});

// Accessories — delete / deactivate (admin only)
catalogRoutes.delete('/accessories/:id', requireRole('super_admin', 'admin'), async (c) => {
  const repo = createCatalogRepo(createDb(c.env.DB));
  const result = await deleteAccessoryService({ repo }, c.req.param('id'));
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
