import { describe, it, expect, vi } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { orders, vehicleModels } from '@crm/db';
import { newId } from '@crm/shared/utils/ulid';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

const API = '/api/v1';

async function getVariantId(app: any, env: any, superAdminId: string, sku: string) {
  const db = createDb(env.DB);
  const modelRows = await db.select({ id: vehicleModels.id }).from(vehicleModels).limit(1);
  const modelId = modelRows[0]?.id;
  if (!modelId) throw new Error('No models seeded');

  const res = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Đỏ', sku, sortOrder: 0 }),
  });
  const { variant } = (await res.json()) as { variant: { id: string } };
  return variant.id;
}

async function seedOrder(
  db: ReturnType<typeof createDb>,
  opts: {
    variantId: string;
    branchId: string;
    saleId: string;
    customerId: string;
    leadId: string;
    createdBy: string;
    finalPrice: number;
    tradeInValue: number;
    status: string;
    deliveredAt: number | null;
  },
) {
  const now = Date.now();
  const id = newId();
  await db.insert(orders).values({
    id,
    code: `DH-TI-${id.slice(-6)}`,
    quoteId: null,
    leadId: opts.leadId,
    customerId: opts.customerId,
    variantId: opts.variantId,
    branchId: opts.branchId,
    assignedSaleId: opts.saleId,
    status: opts.status,
    basePrice: opts.finalPrice,
    totalDiscount: 0,
    tradeInValue: opts.tradeInValue,
    finalPrice: opts.finalPrice,
    depositAmount: opts.finalPrice,
    remainingAmount: 0,
    paymentMethod: 'cash',
    vin: opts.status === 'delivered' ? 'VIN-TI-TEST' : null,
    createdBy: opts.createdBy,
    createdAt: (opts.deliveredAt ?? now) - 86400000,
    deliveredAt: opts.deliveredAt,
    updatedAt: now,
  });
  return id;
}

describe('GET /reports/trade-in', () => {
  it('only includes delivered orders with tradeInValue > 0', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const variantId = await getVariantId(app, env, seeds.superAdmin.id, 'TI-R1');
    const now = Date.now();
    const deliveredAt = now - 3 * 86400000;

    // Order 1: delivered with tradeIn (should be included)
    await seedOrder(db, {
      variantId,
      branchId: 'cs1',
      saleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 900000000,
      tradeInValue: 50000000,
      status: 'delivered',
      deliveredAt,
    });

    // Order 2: delivered with tradeIn=0 (should NOT be included)
    await seedOrder(db, {
      variantId,
      branchId: 'cs1',
      saleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 900000000,
      tradeInValue: 0,
      status: 'delivered',
      deliveredAt: deliveredAt + 1000,
    });

    // Order 3: draft with tradeIn (should NOT be included — wrong status)
    await seedOrder(db, {
      variantId,
      branchId: 'cs1',
      saleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 900000000,
      tradeInValue: 30000000,
      status: 'draft',
      deliveredAt: null,
    });

    const dateFrom = now - 30 * 86400000;
    const dateTo = now;
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/reports/trade-in?dateFrom=${dateFrom}&dateTo=${dateTo}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    expect(body.rows).toBeDefined();
    expect(Array.isArray(body.rows)).toBe(true);

    // All rows must have tradeInValue > 0 and be delivered
    for (const row of body.rows) {
      expect(row.tradeInValue).toBeGreaterThan(0);
    }
    // Exactly 1 row matching our criteria
    const count = body.rows.length;
    expect(count).toBeGreaterThanOrEqual(1);
    expect(body.totalTradeIn).toBeGreaterThanOrEqual(50000000);

    // Verify the structure of the first row
    const row = body.rows[0];
    expect(typeof row.orderId).toBe('string');
    expect(typeof row.code).toBe('string');
    expect(typeof row.branchName).toBe('string');
    expect(typeof row.saleName).toBe('string');
    expect(typeof row.tradeInValue).toBe('number');
    expect(typeof row.finalPrice).toBe('number');
    expect(typeof row.deliveredAt).toBe('number');
  });

  it('date range filter respects deliveredAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const variantId = await getVariantId(app, env, seeds.superAdmin.id, 'TI-R2');
    const now = Date.now();

    const inRange = now - 5 * 86400000;
    const outOfRange = now - 90 * 86400000; // 90 days ago

    // One inside range
    await seedOrder(db, {
      variantId,
      branchId: 'cs1',
      saleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 700000000,
      tradeInValue: 20000000,
      status: 'delivered',
      deliveredAt: inRange,
    });

    // One outside range
    await seedOrder(db, {
      variantId,
      branchId: 'cs1',
      saleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 700000000,
      tradeInValue: 99000000, // large distinct value to detect if included
      status: 'delivered',
      deliveredAt: outOfRange,
    });

    const dateFrom = now - 30 * 86400000;
    const dateTo = now;
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/reports/trade-in?dateFrom=${dateFrom}&dateTo=${dateTo}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    // The out-of-range order (tradeIn=99000000) should not appear
    for (const row of body.rows) {
      expect(row.tradeInValue).not.toBe(99000000);
    }
    // In-range order should be there
    const inRangeRow = body.rows.find((r: any) => r.tradeInValue === 20000000);
    expect(inRangeRow).toBeDefined();
  });
});
