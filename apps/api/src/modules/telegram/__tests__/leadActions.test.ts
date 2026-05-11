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

async function bindSale(env: any, seeds: any, chatId: string) {
  const db = createDb(env.DB);
  await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: chatId });
  return db;
}

async function createLead(db: any, seeds: any, overrides: Partial<any> = {}) {
  const leadsRepo = createLeadsRepo(db);
  const now = Date.now();
  const lead = await leadsRepo.insertLead({
    id: newId(),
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
    createdBy: seeds.saleCs1A.id,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });
  return lead;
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

describe('lead action callbacks (l.acc / l.st / l.pr)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('l.acc accepts an uncontacted lead and updates status to new', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds, { status: 'uncontacted' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 200,
      callback_query: {
        id: 'cbq-acc',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.acc:${lead.id}`,
      },
    });

    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('new');
    expect(after?.acceptedAt).not.toBeNull();

    // sendMessage should have been called with the "Đã tiếp nhận" confirmation
    const sends = fetchSpy.mock.calls.filter(
      (c: any) => typeof c[0] === 'string' && c[0].includes('/sendMessage'),
    );
    const texts = sends.map((c: any) => JSON.parse(c[1].body).text);
    expect(texts.some((t: string) => t.includes('Đã tiếp nhận'))).toBe(true);
  });

  it('l.st changes lead status', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds, {
      status: 'new',
      acceptedAt: Date.now(),
    });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 201,
      callback_query: {
        id: 'cbq-st',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.st:${lead.id}:considering`,
      },
    });

    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('considering');

    const sends = fetchSpy.mock.calls.filter(
      (c: any) => typeof c[0] === 'string' && c[0].includes('/sendMessage'),
    );
    const texts = sends.map((c: any) => JSON.parse(c[1].body).text);
    expect(texts.some((t: string) => t.includes('Đã đổi trạng thái'))).toBe(true);
  });

  it('l.pr changes lead priority', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds, {
      status: 'new',
      priority: 'warm',
      acceptedAt: Date.now(),
    });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // sale can now edit info on their own leads — use the already-bound saleCs1A (chatId 111)
    await postWebhook(app, env, {
      update_id: 202,
      callback_query: {
        id: 'cbq-pr',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.pr:${lead.id}:hot`,
      },
    });

    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.priority).toBe('hot');

    const sends = fetchSpy.mock.calls.filter(
      (c: any) => typeof c[0] === 'string' && c[0].includes('/sendMessage'),
    );
    const texts = sends.map((c: any) => JSON.parse(c[1].body).text);
    expect(texts.some((t: string) => t.includes('Đã đổi ưu tiên'))).toBe(true);
  });

  it('l.st on an already-purchased lead replies with error and does not change status', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const now = Date.now();
    const lead = await createLead(db, seeds, {
      status: 'purchased',
      acceptedAt: now,
      closedAt: now,
    });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 203,
      callback_query: {
        id: 'cbq-stale',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.st:${lead.id}:considering`,
      },
    });

    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    // Status should NOT have changed
    expect(after?.status).toBe('purchased');

    const sends = fetchSpy.mock.calls.filter(
      (c: any) => typeof c[0] === 'string' && c[0].includes('/sendMessage'),
    );
    const texts = sends.map((c: any) => JSON.parse(c[1].body).text);
    // Error message surfaced (from service BadRequestError) — should NOT include success text
    expect(texts.some((t: string) => t.includes('Đã đổi trạng thái'))).toBe(false);
    // At least one message should convey an error (closed lead message from service)
    expect(texts.length).toBeGreaterThan(0);
    const hasError = texts.some(
      (t: string) =>
        t.includes('đã đóng') ||
        t.includes('Không thể') ||
        t.includes('Có lỗi') ||
        t.toLowerCase().includes('lead'),
    );
    expect(hasError).toBe(true);
  });

  it('l.st:<id>:lost routes to the mark-lost confirm flow (status unchanged until confirmed)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds, {
      status: 'new',
      acceptedAt: Date.now(),
    });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 204,
      callback_query: {
        id: 'cbq-lost',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.st:${lead.id}:lost`,
      },
    });

    // Status unchanged (requires explicit confirmation)
    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('new');

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    // Confirm prompt surfaces with both confirm + cancel buttons
    expect(body.text).toContain('Đã mất');
    const btnDatas = body.reply_markup.inline_keyboard
      .flat()
      .map((b: any) => b.callback_data);
    expect(btnDatas).toContain(`ll.confirm:${lead.id}`);
    expect(btnDatas).toContain('ll.cancel');
  });
});
