import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { leads, customers } from '@crm/db';
import { eq } from 'drizzle-orm';

const API = '/api/v1';

/** Create variant, set stock, create order, deposit it, return orderId + variantId */
async function setupDeposited(
  app: any,
  env: any,
  seeds: any,
  skuSuffix: string,
  variantStock: number,
) {
  const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string }[] };
  const v = await authedFetch(
    app,
    env,
    seeds.superAdmin.id,
    `${API}/vehicle-models/${models[0]!.id}/variants`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ color: 'Xanh', sku: `SDE-${skuSuffix}`, sortOrder: 0 }),
    },
  );
  const { variant } = (await v.json()) as { variant: { id: string } };

  if (variantStock > 0) {
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        itemType: 'vehicle_variant',
        itemId: variant.id,
        branchId: 'cs1',
        delta: variantStock,
        reason: 'manual_in',
      }),
    });
  }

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

  return { orderId: order.id, variantId: variant.id };
}

describe('deliver side effects', () => {
  it('deliver decrements variant stock by 1', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId, variantId } = await setupDeposited(app, env, seeds, 'SE1', 3);

    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deliver`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vin: 'VIN-STOCK-TEST' }),
    });

    const inv = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const { items } = (await inv.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(items.find((x) => x.itemId === variantId)?.quantity).toBe(2);
  });

  it('out_of_stock variant at deliver throws and status remains deposited', async () => {
    const { app, env, seeds } = await setupTestApp();
    // Stock = 0
    const { orderId } = await setupDeposited(app, env, seeds, 'SE2', 0);

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deliver`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vin: 'VIN-NOSTOCK' }),
    });
    expect(res.status).toBe(400);

    // Status must still be deposited
    const detail = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}`);
    const { order } = (await detail.json()) as { order: any };
    expect(order.status).toBe('deposited');
  });

  it('deliver updates lead.status=purchased and customer.hasPurchased=true', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId } = await setupDeposited(app, env, seeds, 'SE3', 5);

    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deliver`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vin: 'VIN-LEAD-CUST' }),
    });

    const db = createDb(env.DB as any);
    const lead = await db.query.leads.findFirst({
      where: eq(leads.id, seeds.leadIds[0]!),
    });
    expect(lead?.status).toBe('purchased');

    const customer = await db.query.customers.findFirst({
      where: eq(customers.id, lead!.customerId),
    });
    expect(customer?.hasPurchased).toBe(true);
  });
});
