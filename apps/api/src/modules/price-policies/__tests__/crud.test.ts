import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function getModel(app: any, env: any, userId: string) {
  const r = await authedFetch(app, env, userId, `${API}/vehicle-models`);
  const { models } = (await r.json()) as { models: { id: string }[] };
  return models[0]!.id;
}

const NOW = Date.now();
const FUTURE = NOW + 86400_000 * 30;
const PAST = NOW - 86400_000 * 30;

describe('price policies CRUD', () => {
  it('super_admin creates discount policy', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getModel(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'KM Tết 2026',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: NOW,
        endAt: FUTURE,
        branchId: null,
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { policy: { kind: string; targets: any[] } };
    expect(body.policy.kind).toBe('discount');
    expect(body.policy.targets).toHaveLength(1);
  });

  it('rejects invalid payload for kind', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getModel(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Bad',
        kind: 'discount',
        payload: { wrong: 'shape' }, // not a discount payload
        startAt: NOW,
        endAt: FUTURE,
        branchId: null,
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects endAt <= startAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getModel(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Bad dates',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: FUTURE,
        endAt: NOW,
        branchId: null,
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    expect(res.status).toBe(400);
  });

  it('admin cs1 cannot create policy with branch=null', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getModel(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'Global by admin',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: NOW,
        endAt: FUTURE,
        branchId: null,
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    expect(res.status).toBe(403);
  });

  it('admin cs1 can create policy for cs1', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getModel(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'KM CS1',
        kind: 'discount',
        payload: { discountType: 'amount', discountValue: 500000 },
        startAt: NOW,
        endAt: FUTURE,
        branchId: 'cs1',
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    expect(res.status).toBe(201);
  });

  it('admin cs2 cannot edit cs1 policy', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getModel(app, env, seeds.superAdmin.id);
    const create = await authedFetch(app, env, seeds.adminCs1.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'CS1',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: NOW,
        endAt: FUTURE,
        branchId: 'cs1',
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    const { policy } = (await create.json()) as { policy: { id: string } };
    const res = await authedFetch(
      app,
      env,
      seeds.adminCs2.id,
      `${API}/price-policies/${policy.id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ name: 'Hijacked' }),
      },
    );
    expect(res.status).toBe(403);
  });

  it('marketing cannot create policy', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getModel(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.marketing.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'X',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: NOW,
        endAt: FUTURE,
        branchId: null,
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    expect(res.status).toBe(403);
  });

  it('delete cascades targets', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getModel(app, env, seeds.superAdmin.id);
    const create = await authedFetch(app, env, seeds.superAdmin.id, `${API}/price-policies`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        name: 'ToDel',
        kind: 'discount',
        payload: { discountType: 'percent', discountValue: 5 },
        startAt: NOW,
        endAt: FUTURE,
        branchId: null,
        targets: [{ itemType: 'vehicle_model', itemId: modelId }],
      }),
    });
    const { policy } = (await create.json()) as { policy: { id: string } };
    const del = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/price-policies/${policy.id}`,
      { method: 'DELETE' },
    );
    expect(del.status).toBe(200);
    const get = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `${API}/price-policies/${policy.id}`,
    );
    expect(get.status).toBe(404);
  });
});
