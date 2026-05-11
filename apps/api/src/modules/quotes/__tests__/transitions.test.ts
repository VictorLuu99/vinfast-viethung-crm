import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function makeQuote(
  app: any,
  env: any,
  superId: string,
  saleId: string,
  leadId: string,
) {
  const m = await authedFetch(app, env, superId, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string }[] };
  const v = await authedFetch(
    app,
    env,
    superId,
    `${API}/vehicle-models/${models[0]!.id}/variants`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        color: 'X',
        sku: `XT-${Math.random().toString(36).slice(2, 8).toUpperCase()}`,
        sortOrder: 0,
      }),
    },
  );
  const { variant } = (await v.json()) as { variant: { id: string } };
  const c = await authedFetch(app, env, saleId, `${API}/quotes`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ leadId, variantId: variant.id, policyIds: [] }),
  });
  const { quote } = (await c.json()) as { quote: { id: string } };
  return quote.id;
}

describe('quote transitions', () => {
  it('draft → sent sets sentAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const id = await makeQuote(
      app,
      env,
      seeds.superAdmin.id,
      seeds.saleCs1A.id,
      seeds.leadIds[0]!,
    );
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${id}/send`, {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { quote: { status: string; sentAt: number | null } };
    expect(body.quote.status).toBe('sent');
    expect(body.quote.sentAt).toBeGreaterThan(0);
  });

  it('sent → accepted sets decidedAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const id = await makeQuote(
      app,
      env,
      seeds.superAdmin.id,
      seeds.saleCs1A.id,
      seeds.leadIds[0]!,
    );
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${id}/send`, {
      method: 'POST',
    });
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${id}/accept`, {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      quote: { status: string; decidedAt: number | null };
    };
    expect(body.quote.status).toBe('accepted');
    expect(body.quote.decidedAt).toBeGreaterThan(0);
  });

  it('rejects invalid transition (accepted → sent)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const id = await makeQuote(
      app,
      env,
      seeds.superAdmin.id,
      seeds.saleCs1A.id,
      seeds.leadIds[0]!,
    );
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${id}/send`, {
      method: 'POST',
    });
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${id}/accept`, {
      method: 'POST',
    });
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/quotes/${id}/send`, {
      method: 'POST',
    });
    expect(res.status).toBe(400);
  });

  it('non-creator sale cannot transition', async () => {
    const { app, env, seeds } = await setupTestApp();
    const id = await makeQuote(
      app,
      env,
      seeds.superAdmin.id,
      seeds.saleCs1A.id,
      seeds.leadIds[0]!,
    );
    // saleCs1B is same branch but didn't create
    const res = await authedFetch(app, env, seeds.saleCs1B.id, `${API}/quotes/${id}/send`, {
      method: 'POST',
    });
    expect(res.status).toBe(403);
  });
});
