import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

describe('customer-maintenance', () => {
  it('creates a maintenance entry', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;
    const scheduledAt = Date.now() + 7 * 86_400_000; // 7 days from now

    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scheduledAt, km: 10000, notes: 'Bảo dưỡng 10k km' }),
      },
    );
    expect(res.status).toBe(201);
    const { maintenance } = (await res.json()) as { maintenance: any };
    expect(maintenance.scheduledAt).toBe(scheduledAt);
    expect(maintenance.km).toBe(10000);
    expect(maintenance.completedAt).toBeNull();
  });

  it('update only works when not completed', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;
    const scheduledAt = Date.now() + 7 * 86_400_000;

    // Create
    const createRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scheduledAt }),
      },
    );
    const { maintenance } = (await createRes.json()) as { maintenance: any };
    const mId = maintenance.id;

    // Complete it first
    await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance/${mId}/complete`,
      { method: 'POST' },
    );

    // Now try to update — should fail
    const updateRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance/${mId}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ km: 20000 }),
      },
    );
    expect(updateRes.status).toBe(400);
  });

  it('complete sets completedAt and completedBy', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;
    const scheduledAt = Date.now() + 5 * 86_400_000;

    // Create
    const createRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scheduledAt }),
      },
    );
    const { maintenance } = (await createRes.json()) as { maintenance: any };
    const mId = maintenance.id;

    // Complete
    const completeRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance/${mId}/complete`,
      { method: 'POST' },
    );
    expect(completeRes.status).toBe(200);
    const { maintenance: completed } = (await completeRes.json()) as { maintenance: any };
    expect(completed.completedAt).toBeTruthy();
    expect(completed.completedBy).toBe(seeds.saleCs1A.id);
  });

  it('delete only works when not completed', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;
    const scheduledAt = Date.now() + 3 * 86_400_000;

    // Create
    const createRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ scheduledAt }),
      },
    );
    const { maintenance } = (await createRes.json()) as { maintenance: any };
    const mId = maintenance.id;

    // Complete it
    await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance/${mId}/complete`,
      { method: 'POST' },
    );

    // Try to delete — should fail
    const delRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/maintenance/${mId}`,
      { method: 'DELETE' },
    );
    expect(delRes.status).toBe(400);
  });
});
