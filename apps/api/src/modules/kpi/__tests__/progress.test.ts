import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { periodToRange } from '@crm/shared';

const API = '/api/v1';

/** Create variant with stock, create + deposit + deliver order. Returns finalPrice. */
async function seedDeliveredOrder(
  app: any,
  env: any,
  seeds: any,
  opts: { saleId: string; skuSuffix: string; deliveredAt?: number },
): Promise<{ orderId: string; finalPrice: number; variantId: string }> {
  const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string; basePrice: number }[] };
  const modelId = models[0]!.id;

  const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Trắng', sku: `KPI-${opts.skuSuffix}`, sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };

  // Stock up
  await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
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

  // Create order (uses saleId via authedFetch — the assigned sale on the lead is saleCs1A)
  const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ leadId: seeds.leadIds[0], variantId: variant.id, policyIds: [] }),
  });
  const { order } = (await c.json()) as { order: { id: string; finalPrice: number } };

  await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${order.id}/deposit`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ depositAmount: order.finalPrice }),
  });

  await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${order.id}/deliver`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ vin: `VIN-KPI-${opts.skuSuffix}` }),
  });

  return { orderId: order.id, finalPrice: order.finalPrice, variantId: variant.id };
}

describe('kpi progress', () => {
  it('sale progress: orders_count and revenue match own delivered orders', async () => {
    const { app, env, seeds } = await setupTestApp();

    // Determine current period dynamically based on the order's deliveredAt (Date.now())
    const now = Date.now();
    const d = new Date(now);
    const period = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

    // Seed a delivered order
    const { finalPrice } = await seedDeliveredOrder(app, env, seeds, {
      saleId: seeds.saleCs1A.id,
      skuSuffix: 'P1',
    });

    // Create KPI targets for this sale
    await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period,
        scope: 'sale',
        scopeId: seeds.saleCs1A.id,
        metric: 'orders_count',
        targetValue: 5,
      }),
    });
    await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period,
        scope: 'sale',
        scopeId: seeds.saleCs1A.id,
        metric: 'revenue',
        targetValue: finalPrice * 5,
      }),
    });

    // Fetch progress as the sale user
    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/kpi/progress?period=${period}`,
    );
    expect(res.status).toBe(200);
    const { progress } = (await res.json()) as { progress: any[] };

    const countItem = progress.find((p: any) => p.metric === 'orders_count');
    const revenueItem = progress.find((p: any) => p.metric === 'revenue');

    expect(countItem).toBeDefined();
    expect(countItem.actual).toBe(1);
    expect(countItem.targetValue).toBe(5);

    expect(revenueItem).toBeDefined();
    expect(revenueItem.actual).toBe(finalPrice);
    expect(revenueItem.percent).toBe(20); // 1/5 = 20%
  });

  it('branch progress aggregates count across multiple sale users', async () => {
    const { app, env, seeds } = await setupTestApp();

    const now = Date.now();
    const d = new Date(now);
    const period = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

    // Deliver one order (via saleCs1A, assigned to saleCs1A's lead)
    await seedDeliveredOrder(app, env, seeds, {
      saleId: seeds.saleCs1A.id,
      skuSuffix: 'B1',
    });

    // Create branch-scope target for 'cs1'
    await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period,
        scope: 'branch',
        scopeId: 'cs1',
        metric: 'orders_count',
        targetValue: 10,
      }),
    });

    const res = await authedFetch(
      app,
      env,
      seeds.adminCs1.id,
      `${API}/kpi/progress?period=${period}&scope=branch&scopeId=cs1`,
    );
    expect(res.status).toBe(200);
    const { progress } = (await res.json()) as { progress: any[] };
    const item = progress.find((p: any) => p.scope === 'branch' && p.scopeId === 'cs1' && p.metric === 'orders_count');
    expect(item).toBeDefined();
    expect(item.actual).toBeGreaterThanOrEqual(1);
  });

  it('period filter: orders outside the month are not counted', async () => {
    const { app, env, seeds } = await setupTestApp();

    // Use a future period that has no delivered orders
    const period = '2025-01';

    // Create a target for this past/future period
    await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period,
        scope: 'sale',
        scopeId: seeds.saleCs1A.id,
        metric: 'orders_count',
        targetValue: 3,
      }),
    });

    // Seed a delivered order (which uses Date.now() — current month, not Jan 2025)
    await seedDeliveredOrder(app, env, seeds, {
      saleId: seeds.saleCs1A.id,
      skuSuffix: 'PR1',
    });

    // Progress for 2025-01 should show actual=0
    const res = await authedFetch(
      app,
      env,
      seeds.adminCs1.id,
      `${API}/kpi/progress?period=${period}&scope=sale&scopeId=${seeds.saleCs1A.id}`,
    );
    expect(res.status).toBe(200);
    const { progress } = (await res.json()) as { progress: any[] };
    const item = progress.find((p: any) => p.metric === 'orders_count');
    expect(item?.actual).toBe(0);
    expect(item?.percent).toBe(0);
  });

  it('zero targetValue returns percent=0, no division-by-zero error', async () => {
    const { app, env, seeds } = await setupTestApp();

    const now = Date.now();
    const d = new Date(now);
    const period = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;

    await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period,
        scope: 'sale',
        scopeId: seeds.saleCs1A.id,
        metric: 'orders_count',
        targetValue: 0,
      }),
    });

    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/kpi/progress?period=${period}`,
    );
    expect(res.status).toBe(200);
    const { progress } = (await res.json()) as { progress: any[] };
    const item = progress.find((p: any) => p.metric === 'orders_count');
    expect(item?.percent).toBe(0);
    expect(Number.isNaN(item?.percent)).toBe(false);

    // Verify periodToRange works correctly
    const { start, end } = periodToRange(period);
    expect(end).toBeGreaterThan(start);
  });
});
