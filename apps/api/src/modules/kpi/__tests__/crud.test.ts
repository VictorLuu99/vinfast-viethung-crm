import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

describe('kpi targets crud', () => {
  it('admin can create a KPI target', async () => {
    const { app, env, seeds } = await setupTestApp();
    const period = '2026-05';
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period,
        scope: 'sale',
        scopeId: seeds.saleCs1A.id,
        metric: 'orders_count',
        targetValue: 10,
      }),
    });
    expect(res.status).toBe(201);
    const { target } = (await res.json()) as { target: any };
    expect(target.period).toBe(period);
    expect(target.targetValue).toBe(10);
  });

  it('sale is forbidden from POST/PATCH/DELETE', async () => {
    const { app, env, seeds } = await setupTestApp();

    const postRes = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period: '2026-05',
        scope: 'sale',
        scopeId: seeds.saleCs1A.id,
        metric: 'orders_count',
        targetValue: 5,
      }),
    });
    expect(postRes.status).toBe(403);

    // Create a target as admin first
    const adminRes = await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period: '2026-05',
        scope: 'sale',
        scopeId: seeds.saleCs1A.id,
        metric: 'orders_count',
        targetValue: 5,
      }),
    });
    const { target } = (await adminRes.json()) as { target: any };

    const patchRes = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/kpi/targets/${target.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ targetValue: 8 }),
    });
    expect(patchRes.status).toBe(403);

    const deleteRes = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/kpi/targets/${target.id}`, {
      method: 'DELETE',
    });
    expect(deleteRes.status).toBe(403);
  });

  it('upsert: same period+scope+scopeId+metric updates existing target', async () => {
    const { app, env, seeds } = await setupTestApp();
    const payload = {
      period: '2026-06',
      scope: 'sale',
      scopeId: seeds.saleCs1A.id,
      metric: 'revenue',
      targetValue: 100_000_000,
    };

    // First create
    const r1 = await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    expect(r1.status).toBe(201);
    const { target: t1 } = (await r1.json()) as { target: any };

    // Second create with same key but different value → upsert
    const r2 = await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...payload, targetValue: 200_000_000 }),
    });
    expect(r2.status).toBe(201);
    const { target: t2 } = (await r2.json()) as { target: any };

    // The unique key should resolve to same row with updated value
    expect(t2.targetValue).toBe(200_000_000);
    // The returned ids may differ (upsert returns existing row after conflict)
    // but there should be only one row
    const listRes = await authedFetch(
      app,
      env,
      seeds.adminCs1.id,
      `${API}/kpi/targets?period=2026-06&scope=sale&scopeId=${seeds.saleCs1A.id}`,
    );
    const { targets } = (await listRes.json()) as { targets: any[] };
    const revenueTargets = targets.filter((t: any) => t.metric === 'revenue');
    expect(revenueTargets).toHaveLength(1);
    expect(revenueTargets[0].targetValue).toBe(200_000_000);

    // Suppress unused variable warning
    void t1;
  });

  it('admin can update and delete a target', async () => {
    const { app, env, seeds } = await setupTestApp();
    const r = await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        period: '2026-07',
        scope: 'branch',
        scopeId: 'cs1',
        metric: 'orders_count',
        targetValue: 20,
      }),
    });
    const { target } = (await r.json()) as { target: any };

    const patch = await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets/${target.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ targetValue: 25 }),
    });
    expect(patch.status).toBe(200);
    const { target: updated } = (await patch.json()) as { target: any };
    expect(updated.targetValue).toBe(25);

    const del = await authedFetch(app, env, seeds.adminCs1.id, `${API}/kpi/targets/${target.id}`, {
      method: 'DELETE',
    });
    expect(del.status).toBe(200);
  });
});
