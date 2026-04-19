import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { __resetWebhookDedup } from '../webhook.js';

describe('POST /api/v1/telegram/webhook — /start', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('replies with chat id for /start', async () => {
    const { app, env } = await setupTestApp();
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const res = await app.fetch(
      new Request('http://test.local/api/v1/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          update_id: 1,
          message: { chat: { id: 9999, first_name: 'Nam' }, text: '/start', from: { first_name: 'Nam' } },
        }),
      }),
      env as any,
    );
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalled();
    const call = fetchSpy.mock.calls[0];
    expect(call![0]).toContain('sendMessage');
    const body = JSON.parse(call![1].body);
    expect(body.text).toContain('9999');
  });
});
