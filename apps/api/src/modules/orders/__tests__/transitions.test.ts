import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function makeOrderWithVariant(app: any, env: any, seeds: any, skuSuffix: string) {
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
      body: JSON.stringify({
        color: 'Trắng',
        sku: `TR-${skuSuffix}`,
        sortOrder: 0,
      }),
    },
  );
  const { variant } = (await v.json()) as { variant: { id: string } };

  // Seed inventory for the variant (so delivery can decrement)
  await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', delta: 5, reason: 'manual_in' }),
  });

  const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ leadId: seeds.leadIds[0], variantId: variant.id, policyIds: [] }),
  });
  const { order } = (await c.json()) as { order: { id: string; finalPrice: number } };
  return { orderId: order.id, variantId: variant.id, finalPrice: order.finalPrice };
}

describe('order transitions', () => {
  it('draft → deposited requires depositAmount > 0, sets depositedAt and remaining', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId, finalPrice } = await makeOrderWithVariant(app, env, seeds, 'T1');

    // Should reject depositAmount = 0
    const bad = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deposit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ depositAmount: 0 }),
    });
    expect(bad.status).toBe(400);

    // Valid deposit
    const deposit = Math.floor(finalPrice / 2);
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deposit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ depositAmount: deposit, paymentMethod: 'cash' }),
    });
    expect(res.status).toBe(200);
    const { order } = (await res.json()) as { order: any };
    expect(order.status).toBe('deposited');
    expect(order.depositAmount).toBe(deposit);
    expect(order.remainingAmount).toBe(finalPrice - deposit);
    expect(order.depositedAt).toBeGreaterThan(0);
  });

  it('deposited → delivered requires vin, sets deliveredAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId, finalPrice } = await makeOrderWithVariant(app, env, seeds, 'T2');

    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deposit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ depositAmount: finalPrice }),
    });

    // Missing VIN should fail — we test at draft stage too (invalid transition)
    const bad = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deliver`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vin: '' }),
    });
    expect(bad.status).toBe(400);

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deliver`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vin: 'VIN123456789' }),
    });
    expect(res.status).toBe(200);
    const { order } = (await res.json()) as { order: any };
    expect(order.status).toBe('delivered');
    expect(order.vin).toBe('VIN123456789');
    expect(order.deliveredAt).toBeGreaterThan(0);
  });

  it('delivered → completed sets completedAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId, finalPrice } = await makeOrderWithVariant(app, env, seeds, 'T3');

    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deposit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ depositAmount: finalPrice }),
    });
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deliver`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vin: 'VINTEST' }),
    });

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/complete`, {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    const { order } = (await res.json()) as { order: any };
    expect(order.status).toBe('completed');
    expect(order.completedAt).toBeGreaterThan(0);
  });

  it('cancel from draft OK', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId } = await makeOrderWithVariant(app, env, seeds, 'T4');

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'Khách đổi ý' }),
    });
    expect(res.status).toBe(200);
    const { order } = (await res.json()) as { order: any };
    expect(order.status).toBe('cancelled');
    expect(order.cancelReason).toBe('Khách đổi ý');
    expect(order.cancelledAt).toBeGreaterThan(0);
  });

  it('cancel from deposited OK', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId, finalPrice } = await makeOrderWithVariant(app, env, seeds, 'T5');

    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deposit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ depositAmount: finalPrice }),
    });

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'Hoàn cọc' }),
    });
    expect(res.status).toBe(200);
    const { order } = (await res.json()) as { order: any };
    expect(order.status).toBe('cancelled');
  });

  it('cancel from delivered REJECTED', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId, finalPrice } = await makeOrderWithVariant(app, env, seeds, 'T6');

    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deposit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ depositAmount: finalPrice }),
    });
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deliver`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vin: 'VIN-CANCEL-TEST' }),
    });

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/cancel`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ reason: 'Thử cancel' }),
    });
    expect(res.status).toBe(400);
  });

  it('invalid transition from draft directly to delivered rejected', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { orderId } = await makeOrderWithVariant(app, env, seeds, 'T7');

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${orderId}/deliver`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ vin: 'VIN-SKIP' }),
    });
    expect(res.status).toBe(400);
  });
});
