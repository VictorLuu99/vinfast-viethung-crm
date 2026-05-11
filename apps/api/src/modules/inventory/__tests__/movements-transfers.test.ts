import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function makeVariantStock(app: any, env: any, superAdminId: string, branchId: string, qty: number, sku: string, color: string) {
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

describe('inventory movements + transfers list', () => {
  it('records movement audit with note (re-enabled assertion from T12)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantStock(app, env, seeds.superAdmin.id, 'cs1', 0, 'AUDIT-1', 'Đen').catch(() => {
      throw new Error('helper failed');
    });
    await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variantId, branchId: 'cs1', delta: 4, reason: 'manual_in', note: 'nhập đầu kỳ' }),
    });
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/movements`);
    const body = (await m.json()) as { movements: Array<{ delta: number; reason: string; note: string | null }> };
    const last = body.movements[0]!;
    expect(last.delta).toBe(4);
    expect(last.reason).toBe('manual_in');
    expect(last.note).toBe('nhập đầu kỳ');
  });

  it('lists movements with filters', async () => {
    const { app, env, seeds } = await setupTestApp();
    await makeVariantStock(app, env, seeds.superAdmin.id, 'cs1', 4, 'M-T', 'Đen');
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/movements?reason=manual_in`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { movements: Array<{ reason: string }> };
    expect(body.movements.every((x) => x.reason === 'manual_in')).toBe(true);
  });

  it('admin only sees movements in own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    await makeVariantStock(app, env, seeds.superAdmin.id, 'cs2', 1, 'M-D', 'Đỏ');
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/movements`);
    const body = (await res.json()) as { movements: Array<{ branchId: string }> };
    expect(body.movements.every((x) => x.branchId === 'cs1')).toBe(true);
  });

  it('lists transfers', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantStock(app, env, seeds.superAdmin.id, 'cs1', 5, 'M-V', 'Vàng');
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ fromBranchId: 'cs1', toBranchId: 'cs2', itemType: 'vehicle_variant', itemId: variantId, quantity: 1 }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { transfers: Array<unknown> };
    expect(body.transfers.length).toBeGreaterThanOrEqual(1);
  });
});
