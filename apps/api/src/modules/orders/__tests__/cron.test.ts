import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { orders } from '@crm/db';
import { eq } from 'drizzle-orm';
import { createOrdersRepo } from '../repo.js';
import { autoCancelStaleDraftsService } from '../service.js';

const API = '/api/v1';

async function makeOrder(app: any, env: any, seeds: any, skuSuffix: string) {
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
      body: JSON.stringify({ color: 'Vàng', sku: `CR-${skuSuffix}`, sortOrder: 0 }),
    },
  );
  const { variant } = (await v.json()) as { variant: { id: string } };
  const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ leadId: seeds.leadIds[0], variantId: variant.id, policyIds: [] }),
  });
  const { order } = (await c.json()) as { order: { id: string; finalPrice: number } };
  return order;
}

describe('order cron auto-cancel', () => {
  it('auto-cancel only affects draft orders older than cutoff', async () => {
    const { app, env, seeds } = await setupTestApp();
    const order = await makeOrder(app, env, seeds, 'CR1');

    const db = createDb(env.DB as any);
    // Set createdAt to 8 days ago (stale)
    const eightDaysAgo = Date.now() - 8 * 86_400_000;
    await db.update(orders).set({ createdAt: eightDaysAgo }).where(eq(orders.id, order.id));

    const repo = createOrdersRepo(db);
    const count = await autoCancelStaleDraftsService({ repo }, Date.now() - 7 * 86_400_000);
    expect(count).toBeGreaterThanOrEqual(1);

    const after = await db.query.orders.findFirst({ where: eq(orders.id, order.id) });
    expect(after?.status).toBe('cancelled');
    expect(after?.cancelReason).toBe('auto_stale_draft');
  });

  it('deposited orders are not affected by stale draft cron', async () => {
    const { app, env, seeds } = await setupTestApp();
    const order = await makeOrder(app, env, seeds, 'CR2');

    // Deposit it first
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/orders/${order.id}/deposit`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ depositAmount: order.finalPrice }),
    });

    const db = createDb(env.DB as any);
    // Set createdAt to 8 days ago — but it's deposited, not draft
    const eightDaysAgo = Date.now() - 8 * 86_400_000;
    await db.update(orders).set({ createdAt: eightDaysAgo }).where(eq(orders.id, order.id));

    const repo = createOrdersRepo(db);
    await autoCancelStaleDraftsService({ repo }, Date.now() - 7 * 86_400_000);

    const after = await db.query.orders.findFirst({ where: eq(orders.id, order.id) });
    expect(after?.status).toBe('deposited');
  });
});
