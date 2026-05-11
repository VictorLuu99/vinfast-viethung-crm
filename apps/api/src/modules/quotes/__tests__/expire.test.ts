import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createQuotesRepo } from '../repo.js';
import { expireDueQuotesService } from '../service.js';
import { quotes } from '@crm/db';
import { eq } from 'drizzle-orm';

const API = '/api/v1';

describe('quote expiration', () => {
  it('expires sent quotes whose validUntil is in the past', async () => {
    const { app, env, seeds } = await setupTestApp();
    // Seed a sent quote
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
        body: JSON.stringify({ color: 'EX', sku: 'EXP-1', sortOrder: 0 }),
      },
    );
    const { variant } = (await v.json()) as { variant: { id: string } };
    const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId: variant.id, policyIds: [] }),
    });
    const { quote } = (await c.json()) as { quote: { id: string } };
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${quote.id}/send`, {
      method: 'POST',
    });

    // Manually set validUntil in the past
    const db = createDb(env.DB as any);
    const past = Date.now() - 86400_000;
    await db.update(quotes).set({ validUntil: past }).where(eq(quotes.id, quote.id));

    // Run cron
    const repo = createQuotesRepo(db);
    const count = await expireDueQuotesService({ repo }, Date.now());
    expect(count).toBeGreaterThanOrEqual(1);

    // Verify
    const after = await db.query.quotes.findFirst({ where: eq(quotes.id, quote.id) });
    expect(after?.status).toBe('expired');
  });

  it('does not expire draft quotes', async () => {
    const { app, env, seeds } = await setupTestApp();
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
        body: JSON.stringify({ color: 'DR', sku: 'DRAFT-1', sortOrder: 0 }),
      },
    );
    const { variant } = (await v.json()) as { variant: { id: string } };
    const c = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ leadId: seeds.leadIds[0], variantId: variant.id, policyIds: [] }),
    });
    const { quote } = (await c.json()) as { quote: { id: string } };

    const db = createDb(env.DB as any);
    await db
      .update(quotes)
      .set({ validUntil: Date.now() - 86400_000 })
      .where(eq(quotes.id, quote.id));

    const repo = createQuotesRepo(db);
    await expireDueQuotesService({ repo }, Date.now());

    const after = await db.query.quotes.findFirst({ where: eq(quotes.id, quote.id) });
    expect(after?.status).toBe('draft');
  });
});
