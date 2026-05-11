import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function getFirstVehicleModelId(app: any, env: any, userId: string): Promise<string> {
  const res = await authedFetch(app, env, userId, `${API}/vehicle-models`);
  const body = (await res.json()) as { models: { id: string }[] };
  return body.models[0]!.id;
}

describe('catalog variants', () => {
  it('super_admin creates a variant', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Đen', sku: 'KLARA-S-DEN', sortOrder: 0 }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { variant: { id: string; color: string } };
    expect(body.variant.color).toBe('Đen');
  });

  it('rejects duplicate (model, color)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    const opts = (sku: string) => ({
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Đen', sku, sortOrder: 0 }),
    });
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, opts('KLARA-S-DEN'));
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, opts('KLARA-S-DEN-2'));
    expect(res.status).toBe(409);
  });

  it('rejects duplicate sku', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Đen', sku: 'DUP-SKU', sortOrder: 0 }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Trắng', sku: 'DUP-SKU', sortOrder: 0 }),
    });
    expect(res.status).toBe(409);
  });

  it('marketing cannot create variant', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.marketing.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Đen', sku: 'KLARA-S-DEN', sortOrder: 0 }),
    });
    expect(res.status).toBe(403);
  });

  it('list returns variants nested in model when ?include=variants', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Đen', sku: 'KLARA-S-DEN', sortOrder: 0 }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models?include=variants`);
    const body = (await res.json()) as { models: Array<{ id: string; variants?: { id: string }[] }> };
    const target = body.models.find((m) => m.id === modelId);
    expect(target?.variants?.length).toBeGreaterThanOrEqual(1);
  });

  it('delete soft-deactivates when stock > 0', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'TímStock', sku: 'DEL-T', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', delta: 1, reason: 'manual_in' }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/variants/${variant.id}`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result: string };
    expect(body.result).toBe('deactivated');
  });

  it('delete hard-deletes when no stock', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'NoStock', sku: 'DEL-NS', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/variants/${variant.id}`, { method: 'DELETE' });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { result: string };
    expect(body.result).toBe('deleted');
  });
});
