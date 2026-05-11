import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function seedInventory(app: any, env: any, superAdminId: string) {
  const modelsRes = await authedFetch(app, env, superAdminId, `${API}/vehicle-models`);
  const { models } = (await modelsRes.json()) as { models: { id: string }[] };
  const modelId = models[0]!.id;
  const vRes = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Đen', sku: 'TEST-DEN', sortOrder: 0 }),
  });
  const { variant } = (await vRes.json()) as { variant: { id: string } };
  const aRes = await authedFetch(app, env, superAdminId, `${API}/accessories`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sku: 'HELMET-T', name: 'Mũ', basePrice: 100, sortOrder: 0 }),
  });
  const { accessory } = (await aRes.json()) as { accessory: { id: string } };

  await authedFetch(app, env, superAdminId, `${API}/inventory/adjust`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      itemType: 'vehicle_variant',
      itemId: variant.id,
      branchId: 'cs1',
      delta: 5,
      reason: 'manual_in',
    }),
  });
  return { variantId: variant.id, accessoryId: accessory.id };
}

async function makeVariant(app: any, env: any, superAdminId: string, color: string, sku: string) {
  const res = await authedFetch(app, env, superAdminId, `${API}/vehicle-models`);
  const { models } = (await res.json()) as { models: { id: string }[] };
  const v = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${models[0]!.id}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color, sku, sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };
  return variant.id;
}

describe('inventory list', () => {
  it('super_admin sees all branches', async () => {
    const { app, env, seeds } = await setupTestApp();
    await seedInventory(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ branchId: string; quantity: number }> };
    expect(body.items.find((x) => x.branchId === 'cs1' && x.quantity === 5)).toBeTruthy();
  });

  it('admin sees only own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    await seedInventory(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.adminCs2.id, `${API}/inventory`);
    const body = (await res.json()) as { items: Array<{ branchId: string }> };
    expect(body.items.every((x) => x.branchId === 'cs2')).toBe(true);
  });

  it('lowStockThreshold filter', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { accessoryId } = await seedInventory(app, env, seeds.superAdmin.id);
    // Add a row at quantity 1 so the filter has something to match
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        itemType: 'accessory',
        itemId: accessoryId,
        branchId: 'cs1',
        delta: 1,
        reason: 'manual_in',
      }),
    });
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/inventory?lowStockThreshold=2`,
    );
    const body = (await res.json()) as { items: Array<{ quantity: number }> };
    expect(body.items.length).toBeGreaterThanOrEqual(1);
    expect(body.items.every((x) => x.quantity <= 2)).toBe(true);
  });

  it('itemType filter', async () => {
    const { app, env, seeds } = await setupTestApp();
    await seedInventory(app, env, seeds.superAdmin.id);
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/inventory?itemType=vehicle_variant`,
    );
    const body = (await res.json()) as { items: Array<{ itemType: string }> };
    expect(body.items.every((x) => x.itemType === 'vehicle_variant')).toBe(true);
  });
});

describe('inventory adjust', () => {
  it('admin in own branch increments stock', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariant(app, env, seeds.superAdmin.id, 'Đen', 'ADJ-DEN');
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        itemType: 'vehicle_variant',
        itemId: variantId,
        branchId: 'cs1',
        delta: 3,
        reason: 'manual_in',
      }),
    });
    expect(res.status).toBe(200);
    const list = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const body = (await list.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(body.items.find((x) => x.itemId === variantId)?.quantity).toBe(3);
  });

  it('admin cs1 cannot adjust cs2 stock', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariant(app, env, seeds.superAdmin.id, 'Đen', 'ADJ-DEN-2');
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        itemType: 'vehicle_variant',
        itemId: variantId,
        branchId: 'cs2',
        delta: 3,
        reason: 'manual_in',
      }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects negative result', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariant(app, env, seeds.superAdmin.id, 'Đen', 'ADJ-DEN-3');
    await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        itemType: 'vehicle_variant',
        itemId: variantId,
        branchId: 'cs1',
        delta: 2,
        reason: 'manual_in',
      }),
    });
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        itemType: 'vehicle_variant',
        itemId: variantId,
        branchId: 'cs1',
        delta: -5,
        reason: 'manual_out',
      }),
    });
    expect(res.status).toBe(400);
  });
});
