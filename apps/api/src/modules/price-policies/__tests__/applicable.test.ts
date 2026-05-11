import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function setup(app: any, env: any, userId: string) {
  const m = await authedFetch(app, env, userId, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string }[] };
  const modelId = models[0]!.id;
  const v = await authedFetch(app, env, userId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ color: 'Đen', sku: 'APL-DEN', sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };
  return { modelId, variantId: variant.id };
}

const NOW = Date.now();
const FUTURE = NOW + 86400_000 * 30;
const PAST = NOW - 86400_000 * 30;

describe('applicable policies', () => {
  it('returns policies matching by parent model', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { modelId, variantId } = await setup(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Match by model',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: NOW,
        endAt: FUTURE,
        branchId: null,
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/price-policies/applicable?variantId=${variantId}&branchId=cs1`,
    );
    const body = (await res.json()) as { policies: { name: string }[] };
    expect(body.policies.map((p) => p.name)).toContain('Match by model');
  });

  it('excludes expired policies', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { modelId, variantId } = await setup(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Expired',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: PAST - 86400_000,
        endAt: PAST,
        branchId: null,
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/price-policies/applicable?variantId=${variantId}&branchId=cs1`,
    );
    const body = (await res.json()) as { policies: { name: string }[] };
    expect(body.policies.map((p) => p.name)).not.toContain('Expired');
  });

  it('excludes other-branch policies', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { modelId, variantId } = await setup(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'CS2 only',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: NOW,
        endAt: FUTURE,
        branchId: 'cs2',
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/price-policies/applicable?variantId=${variantId}&branchId=cs1`,
    );
    const body = (await res.json()) as { policies: { name: string }[] };
    expect(body.policies.map((p) => p.name)).not.toContain('CS2 only');
  });
});
