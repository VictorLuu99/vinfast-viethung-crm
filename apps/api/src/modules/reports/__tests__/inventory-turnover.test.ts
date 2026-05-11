import { describe, it, expect, vi } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { inventory, inventoryMovements, vehicleVariants, vehicleModels } from '@crm/db';
import { newId } from '@crm/shared/utils/ulid';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

const API = '/api/v1';

async function getOrCreateVariant(app: any, env: any, superAdminId: string, sku: string) {
  const db = createDb(env.DB);
  const modelRows = await db.select({ id: vehicleModels.id }).from(vehicleModels).limit(1);
  const modelId = modelRows[0]?.id;
  if (!modelId) throw new Error('No models seeded');

  const res = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Xanh', sku, sortOrder: 0 }),
  });
  const { variant } = (await res.json()) as { variant: { id: string } };
  return { variantId: variant.id, modelId };
}

describe('GET /reports/inventory-turnover', () => {
  it('current snapshot returns seeded inventory rows', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const { variantId } = await getOrCreateVariant(app, env, seeds.superAdmin.id, 'INV-T1');
    const now = Date.now();

    // Seed an inventory row directly
    await db.insert(inventory).values({
      itemType: 'vehicle_variant',
      itemId: variantId,
      branchId: 'cs1',
      quantity: 5,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: [inventory.itemType, inventory.itemId, inventory.branchId],
      set: { quantity: 5, updatedAt: now },
    });

    const dateFrom = now - 30 * 86400000;
    const dateTo = now;
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/reports/inventory-turnover?dateFrom=${dateFrom}&dateTo=${dateTo}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    expect(body.current).toBeDefined();
    expect(Array.isArray(body.current)).toBe(true);
    expect(body.turnover).toBeDefined();
    expect(Array.isArray(body.turnover)).toBe(true);

    const row = body.current.find((r: any) => r.itemId === variantId && r.branchId === 'cs1');
    expect(row).toBeDefined();
    expect(row.quantity).toBe(5);
    expect(typeof row.name).toBe('string');
  });

  it('turnover sums only sale movements, not transfer or adjust', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const { variantId } = await getOrCreateVariant(app, env, seeds.superAdmin.id, 'INV-T2');
    const now = Date.now();

    // Seed inventory so movements are valid
    await db.insert(inventory).values({
      itemType: 'vehicle_variant',
      itemId: variantId,
      branchId: 'cs1',
      quantity: 10,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: [inventory.itemType, inventory.itemId, inventory.branchId],
      set: { quantity: 10, updatedAt: now },
    });

    const movBase = {
      itemType: 'vehicle_variant' as const,
      itemId: variantId,
      branchId: 'cs1',
      userId: seeds.superAdmin.id,
      refType: null,
      refId: null,
      note: null,
    };

    const dateFrom = now - 30 * 86400000;
    const inRange = now - 5 * 86400000;

    // 2 sale movements (should be counted)
    await db.insert(inventoryMovements).values([
      { ...movBase, id: newId(), delta: -1, reason: 'sale', createdAt: inRange },
      { ...movBase, id: newId(), delta: -2, reason: 'sale', createdAt: inRange + 1000 },
    ]);

    // 1 transfer movement (should NOT be counted)
    await db.insert(inventoryMovements).values({
      ...movBase,
      id: newId(),
      delta: -3,
      reason: 'transfer_out',
      createdAt: inRange + 2000,
    });

    // 1 adjust movement (should NOT be counted)
    await db.insert(inventoryMovements).values({
      ...movBase,
      id: newId(),
      delta: 5,
      reason: 'manual_in',
      createdAt: inRange + 3000,
    });

    // 1 sale movement outside range (should NOT be counted)
    await db.insert(inventoryMovements).values({
      ...movBase,
      id: newId(),
      delta: -10,
      reason: 'sale',
      createdAt: now - 60 * 86400000,
    });

    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/reports/inventory-turnover?dateFrom=${dateFrom}&dateTo=${now}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    const tvRow = body.turnover.find(
      (r: any) => r.itemId === variantId && r.branchId === 'cs1',
    );
    expect(tvRow).toBeDefined();
    // 2 sale movements: -1 + -2 = soldQty 3
    expect(tvRow.soldQty).toBe(3);
  });

  it('sale role is forbidden (403)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const now = Date.now();
    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/reports/inventory-turnover?dateFrom=${now - 86400000}&dateTo=${now}`,
    );
    expect(res.status).toBe(403);
  });
});
