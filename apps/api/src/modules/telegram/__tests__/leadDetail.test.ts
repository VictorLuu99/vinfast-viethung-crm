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

describe('lead detail callback l.det', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('shows detail + action buttons for a valid seeded lead', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    // Seeded lead is in 'considering' status assigned to saleCs1A.
    const leadId = seeds.leadIds[0]!;
    expect(leadId).toBeDefined();

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 80,
      callback_query: {
        id: 'cbq1',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.det:${leadId}`,
      },
    });

    // answerCallbackQuery + sendMessage — last call is sendMessage
    const calls = fetchSpy.mock.calls;
    const lastSend = calls[calls.length - 1]!;
    const body = JSON.parse(lastSend[1].body);
    expect(body.text).toContain('👤');
    // customer name from seed
    expect(body.text).toContain('Nguyễn Huy Cường');
    expect(body.reply_markup).toBeDefined();
    // Keyboard should include status transitions + Chốt xe for a non-terminal lead
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts.some((t: string) => t.includes('Chốt xe') || t.includes('Đã ghé'))).toBe(true);
    // Not uncontacted — should NOT show Tiếp nhận button
    expect(texts.some((t: string) => t.includes('Tiếp nhận'))).toBe(false);
  });

  it('shows Tiếp nhận button for an uncontacted lead assigned to the user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const leadsRepo = createLeadsRepo(db);
    const now = Date.now();
    const newLeadId = newId();
    await leadsRepo.insertLead({
      id: newLeadId,
      customerId: seeds.customerIds[0]!,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1A.id,
      sourceId: null,
      status: 'uncontacted',
      priority: 'warm',
      receivedAt: now,
      assignedAt: now,
      acceptedAt: null,
      lastStatusAt: now,
      saleNote: null,
      adminNote: null,
      closedAt: null,
      createdBy: seeds.marketing.id,
      createdAt: now,
      updatedAt: now,
    });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 82,
      callback_query: {
        id: 'cbq3',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.det:${newLeadId}`,
      },
    });

    const calls = fetchSpy.mock.calls;
    const lastSend = calls[calls.length - 1]!;
    const body = JSON.parse(lastSend[1].body);
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts.some((t: string) => t.includes('Tiếp nhận'))).toBe(true);
  });

  it('replies with not-found message for invalid lead id', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 81,
      callback_query: {
        id: 'cbq2',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'l.det:nonexistent-lead-id',
      },
    });

    const calls = fetchSpy.mock.calls;
    const lastSend = calls[calls.length - 1]!;
    const body = JSON.parse(lastSend[1].body);
    expect(body.text).toContain('không còn tồn tại');
  });
});
