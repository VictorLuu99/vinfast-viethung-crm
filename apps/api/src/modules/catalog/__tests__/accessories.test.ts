import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

describe('catalog accessories', () => {
  it('super_admin creates accessory', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sku: 'HELMET-RED', name: 'Mũ bảo hiểm đỏ', basePrice: 350000, sortOrder: 0 }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { accessory: { id: string; sku: string } };
    expect(body.accessory.sku).toBe('HELMET-RED');
  });

  it('rejects duplicate sku', async () => {
    const { app, env, seeds } = await setupTestApp();
    const opts = {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sku: 'HELMET-X', name: 'Mũ', basePrice: 100000, sortOrder: 0 }),
    };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, opts);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, opts);
    expect(res.status).toBe(409);
  });

  it('marketing cannot create', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, `${API}/accessories`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sku: 'X-1', name: 'X', basePrice: 100, sortOrder: 0 }),
    });
    expect(res.status).toBe(403);
  });

  it('list filters by search query', async () => {
    const { app, env, seeds } = await setupTestApp();
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sku: 'HELMET-A', name: 'Mũ A', basePrice: 100, sortOrder: 0 }),
    });
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ sku: 'RAIN-A', name: 'Áo mưa A', basePrice: 50, sortOrder: 0 }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories?q=mưa`);
    const body = (await res.json()) as { accessories: { sku: string }[] };
    expect(body.accessories.map((x) => x.sku)).toEqual(['RAIN-A']);
  });
});
