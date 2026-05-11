import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function setup(app: any, env: any, superId: string) {
  // Get model + create variant + create policy applicable to it
  const m = await authedFetch(app, env, superId, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string; basePrice: number | null }[] };
  const modelId = models[0]!.id;

  const v = await authedFetch(app, env, superId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Đen', sku: 'QT-DEN', sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };

  // create discount policy applicable to model
  const NOW = Date.now();
  const p = await authedFetch(app, env, superId, `${API}/price-policies`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'KM 5%',
      kind: 'discount',
      payload: { discountType: 'percent', discountValue: 5 },
      startAt: NOW - 1000,
      endAt: NOW + 86400_000 * 30,
      branchId: null,
      targets: [{ itemType: 'vehicle_model', itemId: modelId }],
    }),
  });
  const { policy } = (await p.json()) as { policy: { id: string } };
  return { modelId, variantId: variant.id, policyId: policy.id, modelBasePrice: models[0]!.basePrice };
}

describe('quotes crud', () => {
  it('sale creates a quote with discount snapshot', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId, policyId, modelBasePrice } = await setup(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: seeds.leadIds[0],
        variantId,
        policyIds: [policyId],
        tradeInValue: 0,
        notes: 'Test quote',
        validUntilDays: 7,
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      quote: {
        code: string;
        basePrice: number;
        totalDiscount: number;
        finalPrice: number;
        status: string;
        appliedPolicies: string;
      };
    };
    expect(body.quote.status).toBe('draft');
    expect(body.quote.basePrice).toBe(modelBasePrice);
    expect(body.quote.totalDiscount).toBe(Math.round(((modelBasePrice ?? 0) * 5) / 100));
    expect(body.quote.finalPrice).toBe((modelBasePrice ?? 0) - body.quote.totalDiscount);
    expect(body.quote.code).toMatch(/^BG-CS1-/);
    const applied = JSON.parse(body.quote.appliedPolicies);
    expect(applied).toHaveLength(1);
    expect(applied[0].kind).toBe('discount');
  });

  it('rejects when policy not applicable to variant', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setup(app, env, seeds.superAdmin.id);
    // Create policy for a NON-existent target
    const p = await authedFetch(app, env, seeds.superAdmin.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Unrelated',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: Date.now() - 1000,
        endAt: Date.now() + 86400_000,
        branchId: null,
        targets: [{ itemType: 'vehicle_variant', itemId: 'non-existent-variant-id' }],
      }),
    });
    const { policy } = (await p.json()) as { policy: { id: string } };
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: seeds.leadIds[0],
        variantId,
        policyIds: [policy.id],
      }),
    });
    expect(res.status).toBe(400);
  });

  it("sale cannot create quote for another sale's lead", async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setup(app, env, seeds.superAdmin.id);
    // The seeded lead is assigned to saleCs1A. saleCs2A is in a different branch.
    const res = await authedFetch(app, env, seeds.saleCs2A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        leadId: seeds.leadIds[0],
        variantId,
        policyIds: [],
      }),
    });
    expect(res.status).toBe(404);
  });

  it('sale lists only own quotes', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setup(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
    });
    // saleCs1B is in same branch (cs1) but didn't create the quote
    const res = await authedFetch(app, env, seeds.saleCs1B.id, `${API}/quotes`);
    const body = (await res.json()) as { quotes: any[] };
    expect(body.quotes).toHaveLength(0);
  });

  it('admin lists all branch quotes', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setup(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
    });
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/quotes`);
    const body = (await res.json()) as { quotes: any[] };
    expect(body.quotes.length).toBeGreaterThanOrEqual(1);
  });

  it('cannot update quote in non-draft status', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setup(app, env, seeds.superAdmin.id);
    const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
    });
    const { quote } = (await c.json()) as { quote: { id: string } };
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${quote.id}/send`, {
      method: 'POST',
    });
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${quote.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ notes: 'updated' }),
    });
    expect(res.status).toBe(400);
  });

  it('cannot delete non-draft quote', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { variantId } = await setup(app, env, seeds.superAdmin.id);
    const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId, policyIds: [] }),
    });
    const { quote } = (await c.json()) as { quote: { id: string } };
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${quote.id}/send`, {
      method: 'POST',
    });
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${quote.id}`, {
      method: 'DELETE',
    });
    expect(res.status).toBe(400);
  });
});
