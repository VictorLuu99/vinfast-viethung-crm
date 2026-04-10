import { describe, it, expect, vi } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

describe('catalog API', () => {
  it('GET /lead-sources returns seeded sources', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/lead-sources');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { sources: any[] };
    expect(body.sources.length).toBeGreaterThanOrEqual(9);
    expect(body.sources.find((s: any) => s.id === 'fb_ads')).toBeDefined();
  });

  it('GET /vehicle-models returns seeded models', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/vehicle-models');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { models: any[] };
    expect(body.models.length).toBeGreaterThanOrEqual(5);
  });

  it('GET /settings requires super_admin', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/settings');
    expect(res.status).toBe(403);
  });

  it('PATCH /settings sets key-value pairs', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/settings', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ceo_group_chat_id: '-100123456', stale_threshold_hours: '24' }),
    });
    expect(res.status).toBe(200);

    const getRes = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/settings');
    const body = (await getRes.json()) as { settings: Record<string, string> };
    expect(body.settings.ceo_group_chat_id).toBe('-100123456');
    expect(body.settings.stale_threshold_hours).toBe('24');
  });
});
