import { describe, it, expect, vi } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

describe('GET /reports/workspace-summary', () => {
  it('sale scope — returns own counts and no lowStock field', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/reports/workspace-summary');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    // Shape checks
    expect(body.todayTasks).toBeDefined();
    expect(typeof body.todayTasks.total).toBe('number');
    expect(typeof body.todayTasks.done).toBe('number');
    expect(typeof body.todayTasks.overdue).toBe('number');
    expect(typeof body.todayTasks.pending).toBe('number');

    expect(body.activeLeads).toBeDefined();
    expect(typeof body.activeLeads.total).toBe('number');
    expect(typeof body.activeLeads.uncontacted).toBe('number');

    expect(typeof body.pendingQuotes).toBe('number');

    expect(body.processingOrders).toBeDefined();
    expect(typeof body.processingOrders.draft).toBe('number');
    expect(typeof body.processingOrders.deposited).toBe('number');

    expect(body.monthlyKpi).toBeDefined();
    expect(typeof body.monthlyKpi.ordersDelivered).toBe('number');
    expect(typeof body.monthlyKpi.revenue).toBe('number');

    // Sale role must NOT include lowStock
    expect(body.lowStock).toBeUndefined();
  });

  it('admin scope — returns branch counts with lowStock array', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/reports/workspace-summary');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    expect(body.todayTasks).toBeDefined();
    expect(body.activeLeads).toBeDefined();
    expect(typeof body.pendingQuotes).toBe('number');
    expect(body.processingOrders).toBeDefined();
    expect(body.monthlyKpi).toBeDefined();

    // Admin must receive lowStock array (empty is fine — no inventory seeded)
    expect(body.lowStock).toBeInstanceOf(Array);
  });

  it('super_admin scope — returns all counts with lowStock array', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/workspace-summary');
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;

    expect(body.todayTasks).toBeDefined();
    expect(typeof body.todayTasks.total).toBe('number');

    expect(body.activeLeads).toBeDefined();
    // Seeded data has 1 active lead (status='considering')
    expect(body.activeLeads.total).toBeGreaterThanOrEqual(1);

    expect(typeof body.pendingQuotes).toBe('number');
    expect(body.processingOrders).toBeDefined();
    expect(body.monthlyKpi).toBeDefined();
    expect(typeof body.monthlyKpi.revenue).toBe('number');

    // super_admin must receive lowStock array
    expect(body.lowStock).toBeInstanceOf(Array);
  });
});
