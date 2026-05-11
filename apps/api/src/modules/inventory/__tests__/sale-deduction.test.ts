import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createInventoryRepo } from '../repo.js';
import { applySaleDeductionService } from '../service.js';

const API = '/api/v1';

describe('applySaleDeduction', () => {
  it('decrements stock and writes sale movement', async () => {
    const { app, env, seeds } = await setupTestApp();
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
    const { models } = (await m.json()) as { models: { id: string }[] };
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${models[0]!.id}/variants`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Bạc', sku: 'SALE-B', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', delta: 3, reason: 'manual_in' }),
    });

    const db = createDb(env.DB as any);
    const repo = createInventoryRepo(db);
    await applySaleDeductionService(
      { repo, actor: { id: seeds.superAdmin.id, role: 'super_admin', branchId: null, username: 'ceo', mustChangePassword: false } },
      { itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', qty: 1, refLeadId: 'lead-test' },
    );

    const inv = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const body = (await inv.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(body.items.find((x) => x.itemId === variant.id)?.quantity).toBe(2);

    const mv = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/movements?reason=sale`);
    const mvBody = (await mv.json()) as { movements: Array<{ refType: string; refId: string }> };
    expect(mvBody.movements[0]!.refType).toBe('lead');
    expect(mvBody.movements[0]!.refId).toBe('lead-test');
  });

  it('throws OUT_OF_STOCK when insufficient', async () => {
    const { app, env, seeds } = await setupTestApp();
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
    const { models } = (await m.json()) as { models: { id: string }[] };
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${models[0]!.id}/variants`, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Tím', sku: 'SALE-T', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    const db = createDb(env.DB as any);
    const repo = createInventoryRepo(db);
    await expect(
      applySaleDeductionService(
        { repo, actor: { id: seeds.superAdmin.id, role: 'super_admin', branchId: null, username: 'ceo', mustChangePassword: false } },
        { itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', qty: 1, refLeadId: 'lead-x' },
      ),
    ).rejects.toMatchObject({ code: 'out_of_stock' });
  });
});
