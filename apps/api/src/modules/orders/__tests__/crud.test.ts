import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function setupVariant(app: any, env: any, superId: string, skuSuffix: string) {
  const m = await authedFetch(app, env, superId, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string; basePrice: number | null }[] };
  const modelId = models[0]!.id;
  const v = await authedFetch(app, env, superId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Đen', sku: `OT-${skuSuffix}`, sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };
  return { modelId, variantId: variant.id, modelBasePrice: models[0]!.basePrice };
}

async function makeAcceptedQuote(app: any, env: any, seeds: any, variantId: string) {
  const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
  });
  const { quote } = (await c.json()) as { quote: { id: string } };
  await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${quote.id}/send`, { method: 'POST' });
  await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${quote.id}/accept`, { method: 'POST' });
  return quote.id;
}

describe('orders crud', () => {
  it('sale creates a direct order with snapshot fields', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId, modelBasePrice } = await setupVariant(app, env, seeds.superAdmin.id, 'C1');
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: seeds.leadIds[0],
        variantId,
        policyIds: [],
        tradeInValue: 0,
        depositAmount: 0,
        notes: 'Test order',
      }),
    });
    expect(res.status).toBe(201);
    const { order } = (await res.json()) as { order: any };
    expect(order.status).toBe('draft');
    expect(order.basePrice).toBe(modelBasePrice);
    expect(order.finalPrice).toBe(modelBasePrice);
    expect(order.depositAmount).toBe(0);
    expect(order.remainingAmount).toBe(modelBasePrice);
    expect(order.code).toMatch(/^DH-CS1-/);
  });

  it('creates order from accepted quote — snapshot copied + quoteId set', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setupVariant(app, env, seeds.superAdmin.id, 'C2');
    const quoteId = await makeAcceptedQuote(app, env, seeds, variantId);

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [], quoteId }),
    });
    expect(res.status).toBe(201);
    const { order } = (await res.json()) as { order: any };
    expect(order.quoteId).toBe(quoteId);
    expect(order.status).toBe('draft');
  });

  it('prevents creating second order from same quote (uniqueness)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setupVariant(app, env, seeds.superAdmin.id, 'C3');
    const quoteId = await makeAcceptedQuote(app, env, seeds, variantId);

    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [], quoteId }),
    });
    // Second convert should fail
    const res2 = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [], quoteId }),
    });
    expect(res2.status).toBe(400);
  });

  it('convert endpoint rejects if quote is not accepted', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setupVariant(app, env, seeds.superAdmin.id, 'C4');
    const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
    });
    const { quote } = (await c.json()) as { quote: { id: string } };
    // Quote is still draft — convert should fail
    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/quotes/${quote.id}/convert-to-order`,
      { method: 'POST' },
    );
    expect(res.status).toBe(400);
  });

  it('sale cannot view orders they did not create', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setupVariant(app, env, seeds.superAdmin.id, 'C5');
    const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
    });
    const { order } = (await c.json()) as { order: { id: string } };
    // saleCs1B did not create — should get 403
    const res = await authedFetch(app, env, seeds.saleCs1B.id, `${API}/orders/${order.id}`);
    expect(res.status).toBe(403);
  });

  it('admin sees all orders in own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setupVariant(app, env, seeds.superAdmin.id, 'C6');
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
    });
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/orders`);
    const { orders } = (await res.json()) as { orders: any[] };
    expect(orders.length).toBeGreaterThanOrEqual(1);
  });

  it('cannot update order in non-draft/non-deposited status', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setupVariant(app, env, seeds.superAdmin.id, 'C7');
    const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
    });
    const { order } = (await c.json()) as { order: { id: string } };
    // Cancel it
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${order.id}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'test' }),
    });
    // Now try to update
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${order.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ notes: 'updated' }),
    });
    expect(res.status).toBe(400);
  });
});
