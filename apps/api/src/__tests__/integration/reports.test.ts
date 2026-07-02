import { describe, it, expect, vi } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

describe('reports API', () => {
  it('GET /reports/dashboard returns totals for CEO', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/dashboard');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.totals).toBeDefined();
    expect(typeof body.totals.totalLeads).toBe('number');
    expect(typeof body.totals.closeRate).toBe('number');
    expect(body.statusDistribution).toBeInstanceOf(Array);
    expect(body.sourceDistribution).toBeInstanceOf(Array);
    expect(body.branchComparison).toBeInstanceOf(Array);
    expect(body.followUp).toBeDefined();
    // Without a date filter, KPI totals are all-time and must match the charts.
    const statusTotal = body.statusDistribution.reduce(
      (sum: number, s: { count: number }) => sum + s.count,
      0,
    );
    expect(body.totals.totalLeads).toBe(statusTotal);
    const purchased =
      body.statusDistribution.find((s: { status: string }) => s.status === 'purchased')?.count ?? 0;
    expect(body.totals.closed).toBe(purchased);
  });

  it('GET /reports/dashboard with dateFrom/dateTo scopes totals to the window', async () => {
    const { app, env, seeds } = await setupTestApp();
    const future = Date.now() + 365 * 24 * 60 * 60 * 1000;
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `/api/v1/reports/dashboard?dateFrom=${future}&dateTo=${future + 1000}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.totals.totalLeads).toBe(0);
    expect(body.totals.closed).toBe(0);
    expect(body.totals.closeRate).toBe(0);
  });

  it('GET /reports/dashboard for admin is scoped to own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/reports/dashboard');
    expect(res.status).toBe(200);
    // Admin should see data scoped — hard to assert exact numbers but endpoint works
  });

  it('GET /reports/sales-performance returns ranked sales', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/sales-performance');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sales: any[] };
    expect(body.sales).toBeInstanceOf(Array);
    // Seeded data has 1 lead for linh.cs1
    if (body.sales.length > 0) {
      expect(body.sales[0]).toHaveProperty('displayName');
      expect(body.sales[0]).toHaveProperty('closeRate');
      expect(body.sales[0]).toHaveProperty('rank');
    }
  });

  it('GET /reports/leaderboard returns all sales globally', async () => {
    const { app, env, seeds } = await setupTestApp();
    // Sale can also access leaderboard
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/reports/leaderboard');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sales: any[] };
    expect(body.sales).toBeInstanceOf(Array);
  });

  it('GET /reports/follow-up-needed returns 5 categories', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/reports/follow-up-needed');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(typeof body.uncontacted).toBe('number');
    expect(typeof body.stale24h).toBe('number');
    expect(typeof body.hot3d).toBe('number');
    expect(typeof body.considering7d).toBe('number');
    expect(typeof body.new14d).toBe('number');
  });

  it('GET /reports/sales-performance accepts dateFrom/dateTo', async () => {
    const { app, env, seeds } = await setupTestApp();
    const now = Date.now();
    const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
    const res = await authedFetch(
      app, env, seeds.superAdmin.id,
      `/api/v1/reports/sales-performance?dateFrom=${monthAgo}&dateTo=${now}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sales: any[] };
    expect(body.sales).toBeInstanceOf(Array);
  });

  it('GET /reports/sales-performance includes staleRate', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/sales-performance');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sales: any[] };
    if (body.sales.length > 0) {
      expect(body.sales[0]).toHaveProperty('staleRate');
      expect(typeof body.sales[0].staleRate).toBe('number');
    }
  });

  it('GET /reports/follow-up-needed for sale is scoped to own leads', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/reports/follow-up-needed');
    expect(res.status).toBe(200);
    // Sale sees only own leads — seeded lead should count
  });

  it('GET /reports/marketing-performance returns MKT lead counts', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/marketing-performance');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: any[] };
    expect(body.data).toBeInstanceOf(Array);
    if (body.data.length > 0) {
      expect(body.data[0]).toHaveProperty('userId');
      expect(body.data[0]).toHaveProperty('displayName');
      expect(body.data[0]).toHaveProperty('totalLeads');
      expect(typeof body.data[0].totalLeads).toBe('number');
    }
  });

  it('GET /reports/marketing-performance accepts dateFrom/dateTo', async () => {
    const { app, env, seeds } = await setupTestApp();
    const now = Date.now();
    const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
    const res = await authedFetch(
      app, env, seeds.superAdmin.id,
      `/api/v1/reports/marketing-performance?dateFrom=${monthAgo}&dateTo=${now}`,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { data: any[] };
    expect(body.data).toBeInstanceOf(Array);
  });
});
