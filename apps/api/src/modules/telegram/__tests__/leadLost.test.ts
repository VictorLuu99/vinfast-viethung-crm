import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { __resetWebhookDedup } from '../webhook.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createSessionRepo } from '../session.js';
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

async function bindSale(env: any, seeds: any, chatId: string) {
  const db = createDb(env.DB);
  await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: chatId });
  return db;
}

async function createLead(db: any, seeds: any, overrides: Partial<any> = {}) {
  const leadsRepo = createLeadsRepo(db);
  const now = Date.now();
  return leadsRepo.insertLead({
    id: newId(),
    customerId: seeds.customerIds[0]!,
    branchId: 'cs1',
    assignedSaleId: seeds.saleCs1A.id,
    sourceId: null,
    status: 'considering',
    priority: 'warm',
    receivedAt: now,
    assignedAt: now,
    acceptedAt: now,
    lastStatusAt: now,
    saleNote: null,
    adminNote: null,
    closedAt: null,
    createdBy: seeds.saleCs1A.id,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });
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

function allSendMessageTexts(fetchSpy: any): string[] {
  return fetchSpy.mock.calls
    .filter((c: any) => typeof c[0] === 'string' && c[0].includes('/sendMessage'))
    .map((c: any) => JSON.parse(c[1].body).text as string);
}

describe('mark-lost flow (l.lost / ll.confirm / ll.cancel / lr.skip + text reason + /cancel)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('l.lost sends confirm prompt with ll.confirm and ll.cancel buttons', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 300,
      callback_query: {
        id: 'cbq-lost-start',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.lost:${lead.id}`,
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Đã mất');
    const btnDatas = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(btnDatas).toContain(`ll.confirm:${lead.id}`);
    expect(btnDatas).toContain('ll.cancel');

    // No status change yet
    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('considering');
  });

  it('ll.confirm starts reason session and sends reason prompt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 301,
      callback_query: {
        id: 'cbq-lost-confirm',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `ll.confirm:${lead.id}`,
      },
    });

    // Session exists
    const session = await createSessionRepo(db).get('111');
    expect(session?.stateKey).toBe(`lost_reason:${lead.id}`);

    // Last send includes reason prompt with skip button
    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Nhập lý do');
    const btnDatas = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(btnDatas).toContain('lr.skip');

    // Lead still not changed
    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('considering');
  });

  it('plain text after ll.confirm marks lead lost with text as reason and clears session', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Step 2: confirm
    await postWebhook(app, env, {
      update_id: 310,
      callback_query: {
        id: 'cbq-confirm',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `ll.confirm:${lead.id}`,
      },
    });

    // Step 3a: user types a reason
    await postWebhook(app, env, {
      update_id: 311,
      message: { chat: { id: 111 }, text: 'Khách chọn hãng khác', from: {} },
    });

    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('lost');
    expect(after?.closedAt).not.toBeNull();
    expect(after?.saleNote).toBe('Khách chọn hãng khác');

    // Session cleared
    const session = await createSessionRepo(db).get('111');
    expect(session).toBeNull();

    // Success message surfaced
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã đánh dấu Đã mất'))).toBe(true);
  });

  it('lr.skip marks lead lost with null reason and clears session', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds, { saleNote: 'prior note' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Confirm first to set up session
    await postWebhook(app, env, {
      update_id: 320,
      callback_query: {
        id: 'cbq-conf-skip',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `ll.confirm:${lead.id}`,
      },
    });

    // Skip
    await postWebhook(app, env, {
      update_id: 321,
      callback_query: {
        id: 'cbq-skip',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'lr.skip',
      },
    });

    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('lost');
    // null reason → saleNote stays as the prior value (service falls back to lead.saleNote)
    expect(after?.saleNote).toBe('prior note');

    const session = await createSessionRepo(db).get('111');
    expect(session).toBeNull();
  });

  it('ll.cancel does not change lead and sends "Đã hủy"', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 330,
      callback_query: {
        id: 'cbq-cancel',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'll.cancel',
      },
    });

    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('considering');

    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã hủy'))).toBe(true);
  });

  it('/cancel clears any open session and confirms', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);

    // Pre-seed a lost_reason session as if user had confirmed
    await createSessionRepo(db).upsert('111', seeds.saleCs1A.id, `lost_reason:${lead.id}`, {});

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 340,
      message: { chat: { id: 111 }, text: '/cancel', from: {} },
    });

    const session = await createSessionRepo(db).get('111');
    expect(session).toBeNull();

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Đã hủy thao tác');
  });
});
