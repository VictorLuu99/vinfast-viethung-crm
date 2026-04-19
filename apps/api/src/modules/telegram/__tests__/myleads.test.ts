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

describe('/mylead flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('sends tab selector + home/back buttons for /mylead command', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 50,
      message: { chat: { id: 111 }, text: '/mylead', from: {} },
    });

    // Last fetch call is the sendMessage
    const calls = fetchSpy.mock.calls;
    const lastSend = calls[calls.length - 1]!;
    const body = JSON.parse(lastSend[1].body);
    expect(body.text).toContain('Lead của bạn');
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts.some((t: string) => t.includes('Cần làm'))).toBe(true);
    expect(texts.some((t: string) => t.includes('Đang xử lý'))).toBe(true);
    expect(texts.some((t: string) => t.includes('Đã chốt'))).toBe(true);
  });

  it('ml.tab callback switches tabs', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 51,
      callback_query: {
        id: 'cbq1',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ml.tab:need:1',
      },
    });

    // Expected: answerCallbackQuery + sendMessage
    const calls = fetchSpy.mock.calls;
    const lastSend = calls[calls.length - 1]!;
    const body = JSON.parse(lastSend[1].body);
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    // Active tab marker ✓ should be on "Cần làm"
    expect(texts.some((t: string) => t.startsWith('✓ 🔥'))).toBe(true);
  });
});
