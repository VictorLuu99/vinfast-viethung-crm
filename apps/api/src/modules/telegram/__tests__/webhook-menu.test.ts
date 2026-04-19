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

describe('POST /api/v1/telegram/webhook — /menu', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('sale sees lead + report buttons', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 2,
      message: { chat: { id: 111 }, text: '/menu', from: {} },
    });

    const body = JSON.parse(fetchSpy.mock.calls[0]![1].body);
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts).toContain('📋 Lead của tôi');
    expect(texts).toContain('📊 Báo cáo tôi');
  });

  it('unknown chatId gets liaison message', async () => {
    const { app, env } = await setupTestApp();
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 3,
      message: { chat: { id: 404404 }, text: '/menu', from: {} },
    });

    const body = JSON.parse(fetchSpy.mock.calls[0]![1].body);
    expect(body.text).toContain('chưa được liên kết');
  });

  it('marketing sees new lead + customer search buttons', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.marketing.id, { telegramChatId: '222' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 4,
      message: { chat: { id: 222 }, text: '/menu', from: {} },
    });

    const body = JSON.parse(fetchSpy.mock.calls[0]![1].body);
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts).toContain('➕ Tạo lead mới');
    expect(texts).toContain('🔍 Tra khách');
    expect(texts).not.toContain('📊 Báo cáo tôi');
  });
});
