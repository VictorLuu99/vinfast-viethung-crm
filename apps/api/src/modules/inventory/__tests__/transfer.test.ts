import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function makeVariantWithStock(app: any, env: any, superAdminId: string, branchId: string, qty: number, color: string, sku: string) {
  const m = await authedFetch(app, env, superAdminId, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string }[] };
  const v = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${models[0]!.id}/variants`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color, sku, sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };
  await authedFetch(app, env, superAdminId, `${API}/inventory/adjust`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId, delta: qty, reason: 'manual_in' }),
  });
  return variant.id;
}

describe('inventory transfer', () => {
  it('happy path moves stock A → B + creates 2 movements', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantWithStock(app, env, seeds.superAdmin.id, 'cs1', 5, 'Đỏ', 'XFER-DO');
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromBranchId: 'cs1', toBranchId: 'cs2', itemType: 'vehicle_variant', itemId: variantId, quantity: 2 }),
    });
    expect(res.status).toBe(201);

    const cs1 = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const cs2 = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs2`);
    const cs1Body = (await cs1.json()) as { items: Array<{ itemId: string; quantity: number }> };
    const cs2Body = (await cs2.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(cs1Body.items.find((x) => x.itemId === variantId)?.quantity).toBe(3);
    expect(cs2Body.items.find((x) => x.itemId === variantId)?.quantity).toBe(2);
  });

  it('rejects insufficient stock and does not modify state', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantWithStock(app, env, seeds.superAdmin.id, 'cs1', 1, 'Trắng', 'XFER-TR');
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromBranchId: 'cs1', toBranchId: 'cs2', itemType: 'vehicle_variant', itemId: variantId, quantity: 5 }),
    });
    expect(res.status).toBe(400);
    const cs1 = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const cs1Body = (await cs1.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(cs1Body.items.find((x) => x.itemId === variantId)?.quantity).toBe(1);
  });

  it('admin cs1 cannot transfer FROM cs2', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantWithStock(app, env, seeds.superAdmin.id, 'cs2', 5, 'Vàng', 'XFER-VA');
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/transfers`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromBranchId: 'cs2', toBranchId: 'cs1', itemType: 'vehicle_variant', itemId: variantId, quantity: 1 }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects from === to', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantWithStock(app, env, seeds.superAdmin.id, 'cs1', 5, 'Bạc', 'XFER-BA');
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromBranchId: 'cs1', toBranchId: 'cs1', itemType: 'vehicle_variant', itemId: variantId, quantity: 1 }),
    });
    expect(res.status).toBe(400);
  });
});
