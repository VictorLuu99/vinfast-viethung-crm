import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { __resetWebhookDedup } from '../webhook.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { newId } from '@crm/shared/utils/ulid';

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

function lastSendMessageBody(fetchSpy: any): any {
  const calls = fetchSpy.mock.calls;
  for (let i = calls.length - 1; i >= 0; i--) {
    const [url, init] = calls[i];
    if (typeof url === 'string' && url.includes('/sendMessage')) {
      return JSON.parse(init.body);
    }
  }
  return null;
}

function fmtMonth(year: number, month: number): string {
  return `${String(month).padStart(2, '0')}/${year}`;
}

async function bindSale(env: any, userId: string, chatId: string) {
  const db = createDb(env.DB);
  await createUsersRepo(db).update(userId, { telegramChatId: chatId });
  return db;
}

async function insertPurchasedLead(
  db: any,
  seeds: any,
  saleId: string,
  branchId: string,
  when: number = Date.now(),
) {
  const leadsRepo = createLeadsRepo(db);
  return leadsRepo.insertLead({
    id: newId(),
    customerId: seeds.customerIds[0]!,
    branchId,
    assignedSaleId: saleId,
    sourceId: null,
    status: 'purchased',
    priority: 'warm',
    receivedAt: when,
    assignedAt: when,
    acceptedAt: when,
    lastStatusAt: when,
    saleNote: null,
    adminNote: null,
    closedAt: when,
    createdBy: seeds.marketing.id,
    createdAt: when,
    updatedAt: when,
  });
}

describe('Telegram report handlers', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('/report command sends personal report for current month', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds.saleCs1A.id, '111');
    const now = Date.now();
    const d = new Date(now);
    // Insert a purchased lead in current month for this sale
    await insertPurchasedLead(db, seeds, seeds.saleCs1A.id, 'cs1', now);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 1001,
      message: { chat: { id: 111 }, text: '/report', from: {} },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Báo cáo của');
    expect(body.text).toContain(seeds.saleCs1A.username === 'linh.cs1' ? 'Chị Linh' : '');
    expect(body.text).toContain(`tháng ${fmtMonth(d.getFullYear(), d.getMonth() + 1)}`);
    expect(body.text).toContain('Lead tiếp nhận:');
    expect(body.text).toContain('Đã chốt:');
    expect(body.text).toContain('Close rate:');

    // Expect buttons: prev month, leaderboard, menu
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts.some((t: string) => t.includes('Tháng trước'))).toBe(true);
    expect(texts.some((t: string) => t.includes('Xếp hạng'))).toBe(true);
    expect(texts.some((t: string) => t.includes('Menu'))).toBe(true);
  });

  it('rp.me callback sends personal report', async () => {
    const { app, env, seeds } = await setupTestApp();
    await bindSale(env, seeds.saleCs1A.id, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 1002,
      callback_query: {
        id: 'cbq-rp-me',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'rp.me',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Báo cáo của');
    const now = new Date();
    expect(body.text).toContain(fmtMonth(now.getFullYear(), now.getMonth() + 1));
  });

  it('rp.prev callback shows report for the specified target month', async () => {
    const { app, env, seeds } = await setupTestApp();
    await bindSale(env, seeds.saleCs1A.id, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Ask for January 2023 — deterministic past month
    await postWebhook(app, env, {
      update_id: 1003,
      callback_query: {
        id: 'cbq-rp-prev',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'rp.prev:2023:1',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('tháng 01/2023');
    // The "Tháng trước" button should now point to 12/2022
    const prevBtn = body.reply_markup.inline_keyboard
      .flat()
      .find((b: any) => b.text?.includes('Tháng trước'));
    expect(prevBtn?.callback_data).toBe('rp.prev:2022:12');
  });

  it('rp.board shows leaderboard with medal prefixes and marks current user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds.saleCs1A.id, '111');

    // Seed purchased leads in current month — more for saleCs1A so it ranks #1
    const now = Date.now();
    await insertPurchasedLead(db, seeds, seeds.saleCs1A.id, 'cs1', now);
    await insertPurchasedLead(db, seeds, seeds.saleCs1A.id, 'cs1', now);
    await insertPurchasedLead(db, seeds, seeds.saleCs1B.id, 'cs1', now);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 1004,
      callback_query: {
        id: 'cbq-rp-board',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'rp.board',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Top Sale chi nhánh');
    expect(body.text).toContain('🥇');
    // Current user's row should have 🎯 bạn marker
    expect(body.text).toContain('🎯 bạn');
    // Chị Linh is #1 — so 🥇 line contains "Chị Linh" and "🎯 bạn"
    const linhLine = body.text
      .split('\n')
      .find((l: string) => l.includes('🥇'));
    expect(linhLine).toContain('Chị Linh');
    expect(linhLine).toContain('🎯 bạn');

    // Buttons: personal report + menu
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts.some((t: string) => t.includes('Báo cáo tôi'))).toBe(true);
    expect(texts.some((t: string) => t.includes('Menu'))).toBe(true);
  });

  it('rp.board for user without branchId shows graceful fallback', async () => {
    const { app, env, seeds } = await setupTestApp();
    // marketing has no branchId — bind chat
    await bindSale(env, seeds.marketing.id, '222');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 1005,
      callback_query: {
        id: 'cbq-rp-board-noBranch',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'rp.board',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('chưa thuộc chi nhánh');
  });

  it('rp.board with no month data shows empty-state message', async () => {
    const { app, env, seeds } = await setupTestApp();
    // saleCs2A is alone in branch cs2 and has no leads this month
    await bindSale(env, seeds.saleCs2A.id, '333');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 1006,
      callback_query: {
        id: 'cbq-rp-board-empty',
        from: { id: 333 },
        message: { chat: { id: 333 } },
        data: 'rp.board',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Chưa có dữ liệu tháng này');
  });
});
