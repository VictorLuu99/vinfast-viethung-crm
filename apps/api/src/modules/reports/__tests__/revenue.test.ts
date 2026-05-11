import { describe, it, expect, vi } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { orders, vehicleVariants, vehicleModels } from '@crm/db';
import { newId } from '@crm/shared/utils/ulid';
import { eq, inArray } from 'drizzle-orm';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

const API = '/api/v1';

async function getFirstVariantId(app: any, env: any, superAdminId: string, sku: string): Promise<string> {
  const db = createDb(env.DB);
  // Try to get an existing model
  const modelRows = await db.select({ id: vehicleModels.id }).from(vehicleModels).limit(1);
  const modelId = modelRows[0]?.id;
  if (!modelId) throw new Error('No models seeded');

  // Create a variant
  const res = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Đen', sku, sortOrder: 0 }),
  });
  const { variant } = (await res.json()) as { variant: { id: string } };
  return variant.id;
}

async function seedDeliveredOrder(
  db: ReturnType<typeof createDb>,
  opts: {
    variantId: string;
    branchId: string;
    assignedSaleId: string;
    customerId: string;
    leadId: string;
    createdBy: string;
    finalPrice: number;
    deliveredAt: number;
    tradeInValue?: number;
  },
) {
  const now = Date.now();
  const id = newId();
  await db.insert(orders).values({
    id,
    code: `DH-TEST-${id.slice(-6)}`,
    quoteId: null,
    leadId: opts.leadId,
    customerId: opts.customerId,
    variantId: opts.variantId,
    branchId: opts.branchId,
    assignedSaleId: opts.assignedSaleId,
    status: 'delivered',
    basePrice: opts.finalPrice,
    totalDiscount: 0,
    tradeInValue: opts.tradeInValue ?? 0,
    finalPrice: opts.finalPrice,
    depositAmount: opts.finalPrice,
    remainingAmount: 0,
    paymentMethod: 'cash',
    vin: 'VIN-TEST',
    createdBy: opts.createdBy,
    createdAt: opts.deliveredAt - 86400000,
    deliveredAt: opts.deliveredAt,
    updatedAt: now,
  });
  return id;
}

describe('GET /reports/revenue', () => {
  it('groupBy=sale aggregates orders and revenue correctly', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const variantId = await getFirstVariantId(app, env, seeds.superAdmin.id, 'REV-S1');
    const now = Date.now();
    const deliveredAt = now - 3 * 86400000; // 3 days ago

    // Seed 2 delivered orders for saleCs1A
    await seedDeliveredOrder(db, {
      variantId,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 1000000,
      deliveredAt,
    });
    await seedDeliveredOrder(db, {
      variantId,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 2000000,
      deliveredAt: deliveredAt + 1000,
    });

    const dateFrom = now - 7 * 86400000;
    const dateTo = now;
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/reports/revenue?groupBy=sale&dateFrom=${dateFrom}&dateTo=${dateTo}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    expect(body.rows).toBeDefined();
    expect(body.totalOrders).toBeGreaterThanOrEqual(2);
    expect(body.totalRevenue).toBeGreaterThanOrEqual(3000000);

    const saleRow = body.rows.find((r: any) => r.key === seeds.saleCs1A.id);
    expect(saleRow).toBeDefined();
    expect(saleRow.ordersCount).toBe(2);
    expect(saleRow.revenue).toBe(3000000);
  });

  it('date range filter excludes orders outside the range', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const variantId = await getFirstVariantId(app, env, seeds.superAdmin.id, 'REV-S2');
    const now = Date.now();

    // One order inside range, one outside (60 days ago)
    const inside = now - 5 * 86400000;
    const outside = now - 60 * 86400000;

    await seedDeliveredOrder(db, {
      variantId,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 5000000,
      deliveredAt: inside,
    });
    await seedDeliveredOrder(db, {
      variantId,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 9000000,
      deliveredAt: outside,
    });

    const dateFrom = now - 30 * 86400000;
    const dateTo = now;
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/reports/revenue?groupBy=sale&dateFrom=${dateFrom}&dateTo=${dateTo}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    const saleRow = body.rows.find((r: any) => r.key === seeds.saleCs1A.id);
    // Should have 1 inside only (5000000), not the 9000000 one
    expect(saleRow).toBeDefined();
    expect(saleRow.revenue).toBe(5000000);
    expect(saleRow.ordersCount).toBe(1);
  });

  it('sale role sees only own orders (scope enforcement)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const variantId = await getFirstVariantId(app, env, seeds.superAdmin.id, 'REV-S3');
    const now = Date.now();
    const deliveredAt = now - 2 * 86400000;

    // 2 orders: one for saleCs1A, one for saleCs1B
    await seedDeliveredOrder(db, {
      variantId,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1A.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1A.id,
      finalPrice: 1000000,
      deliveredAt,
    });
    await seedDeliveredOrder(db, {
      variantId,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1B.id,
      customerId: seeds.customerIds[0]!,
      leadId: seeds.leadIds[0]!,
      createdBy: seeds.saleCs1B.id,
      finalPrice: 2000000,
      deliveredAt: deliveredAt + 1000,
    });

    const dateFrom = now - 7 * 86400000;
    const dateTo = now;

    // saleCs1A should only see their own row
    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/reports/revenue?groupBy=sale&dateFrom=${dateFrom}&dateTo=${dateTo}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    // All rows must be for saleCs1A
    for (const row of body.rows) {
      expect(row.key).toBe(seeds.saleCs1A.id);
    }
    expect(body.totalOrders).toBe(1);
    expect(body.totalRevenue).toBe(1000000);
  });
});
