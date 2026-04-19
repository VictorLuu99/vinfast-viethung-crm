import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { __resetWebhookDedup } from '../webhook.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';

function postWebhook(app: any, env: any, body: any) {
  return app.fetch(
    new Request('http://test.local/api/v1/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    env as any,
  );
}

describe('POST /api/v1/telegram/webhook — /help', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('sale sees /mylead and /report in help list', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 500,
      message: { chat: { id: 111 }, text: '/help', from: {} },
    });

    const body = JSON.parse(fetchSpy.mock.calls[0]![1].body);
    expect(body.text).toContain('/mylead');
    expect(body.text).toContain('/report');
    // Should still list public commands
    expect(body.text).toContain('/start');
    expect(body.text).toContain('/menu');
    expect(body.text).toContain('/cancel');
    // Marketing-only command should NOT appear for sale
    expect(body.text).not.toContain('/newlead');
  });

  it('marketing sees /newlead but NOT /mylead', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.marketing.id, { telegramChatId: '222' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 501,
      message: { chat: { id: 222 }, text: '/help', from: {} },
    });

    const body = JSON.parse(fetchSpy.mock.calls[0]![1].body);
    expect(body.text).toContain('/newlead');
    expect(body.text).not.toContain('/mylead');
    expect(body.text).not.toContain('/report');
  });
});
