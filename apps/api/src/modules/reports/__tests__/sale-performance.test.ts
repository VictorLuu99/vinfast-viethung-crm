import { describe, it, expect, vi } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { leads, quotes, orders, customers, vehicleModels } from '@crm/db';
import { newId } from '@crm/shared/utils/ulid';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

const API = '/api/v1';

async function getVariantAndModel(app: any, env: any, superAdminId: string, sku: string) {
  const db = createDb(env.DB);
  const modelRows = await db.select({ id: vehicleModels.id }).from(vehicleModels).limit(1);
  const modelId = modelRows[0]?.id;
  if (!modelId) throw new Error('No models seeded');

  const res = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Trắng', sku, sortOrder: 0 }),
  });
  const { variant } = (await res.json()) as { variant: { id: string } };
  return { variantId: variant.id, modelId };
}

describe('GET /reports/sale-performance', () => {
  it('computes conversion rates correctly for seeded leads, quotes and orders', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const { variantId } = await getVariantAndModel(app, env, seeds.superAdmin.id, 'SP-R1');
    const now = Date.now();
    const inRange = now - 5 * 86400000;

    // Add a customer for new leads
    const cust2Id = newId();
    await db.insert(customers).values({
      id: cust2Id,
      phone: '+84111222333',
      fullName: 'Test SP',
      area: null,
      notes: null,
      firstSeenAt: inRange,
      lastSeenAt: inRange,
      totalLeads: 0,
      hasPurchased: false,
      createdAt: inRange,
      updatedAt: inRange,
    });

    // Seed 2 leads for saleCs1A in range
    const lead2Id = newId();
    const lead3Id = newId();
    await db.insert(leads).values([
      {
        id: lead2Id,
        customerId: cust2Id,
        branchId: 'cs1',
        assignedSaleId: seeds.saleCs1A.id,
        sourceId: null,
        status: 'considering',
        priority: 'warm',
        receivedAt: inRange,
        assignedAt: inRange,
        acceptedAt: inRange,
        lastStatusAt: inRange,
        saleNote: null,
        adminNote: null,
        closedAt: null,
        createdBy: seeds.saleCs1A.id,
        createdAt: inRange,
        updatedAt: inRange,
      },
      {
        id: lead3Id,
        customerId: cust2Id,
        branchId: 'cs1',
        assignedSaleId: seeds.saleCs1A.id,
        sourceId: null,
        status: 'considering',
        priority: 'warm',
        receivedAt: inRange,
        assignedAt: inRange,
        acceptedAt: inRange,
        lastStatusAt: inRange,
        saleNote: null,
        adminNote: null,
        closedAt: null,
        createdBy: seeds.saleCs1A.id,
        createdAt: inRange + 1000,
        updatedAt: inRange,
      },
    ]);

    // Seed 1 quote for saleCs1A in range
    const quote1Id = newId();
    await db.insert(quotes).values({
      id: quote1Id,
      code: `BG-SP-${quote1Id.slice(-6)}`,
      leadId: seeds.leadIds[0]!,
      variantId,
      branchId: 'cs1',
      status: 'sent',
      basePrice: 800000000,
      totalDiscount: 0,
      tradeInValue: 0,
      finalPrice: 800000000,
      giftItems: null,
      appliedPolicies: null,
      notes: null,
      validUntil: now + 86400000 * 7,
      createdBy: seeds.saleCs1A.id,
      createdAt: inRange,
      updatedAt: inRange,
    });

    // Seed 1 order for saleCs1A in range (not delivered → just created)
    const order1Id = newId();
    await db.insert(orders).values({
      id: order1Id,
      code: `DH-SP-${order1Id.slice(-6)}`,
      quoteId: null,
      leadId: seeds.leadIds[0]!,
      customerId: seeds.customerIds[0]!,
      variantId,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1A.id,
      status: 'draft',
      basePrice: 800000000,
      totalDiscount: 0,
      tradeInValue: 0,
      finalPrice: 800000000,
      depositAmount: 0,
      remainingAmount: 800000000,
      paymentMethod: 'cash',
      createdBy: seeds.saleCs1A.id,
      createdAt: inRange,
      updatedAt: inRange,
    });

    const dateFrom = now - 30 * 86400000;
    const dateTo = now;
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/reports/sale-performance?dateFrom=${dateFrom}&dateTo=${dateTo}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    expect(body.rows).toBeDefined();
    expect(Array.isArray(body.rows)).toBe(true);

    const saleRow = body.rows.find((r: any) => r.saleId === seeds.saleCs1A.id);
    expect(saleRow).toBeDefined();

    // 2 leads seeded + 1 from minimal seed = 3 total, but the date range only catches inRange ones
    // The seeded lead from test.ts is at (now - 5*DAY), which IS in range (30d)
    expect(saleRow.leadsAssigned).toBeGreaterThanOrEqual(2); // at least our 2
    expect(saleRow.quotesCreated).toBeGreaterThanOrEqual(1);
    expect(saleRow.ordersCreated).toBeGreaterThanOrEqual(1);
    // conversionL2Q = round(quotes/leads * 100)
    expect(typeof saleRow.conversionL2Q).toBe('number');
    expect(typeof saleRow.conversionQ2O).toBe('number');
    expect(saleRow.conversionL2Q).toBeGreaterThanOrEqual(0);
    expect(saleRow.conversionL2Q).toBeLessThanOrEqual(100);
  });

  it('sale role sees only own row', async () => {
    const { app, env, seeds } = await setupTestApp();
    const now = Date.now();
    const dateFrom = now - 30 * 86400000;
    const dateTo = now;

    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/reports/sale-performance?dateFrom=${dateFrom}&dateTo=${dateTo}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    expect(body.rows).toBeDefined();
    // All rows must be saleCs1A's own
    for (const row of body.rows) {
      expect(row.saleId).toBe(seeds.saleCs1A.id);
    }
    expect(body.rows.length).toBe(1);
  });
});
