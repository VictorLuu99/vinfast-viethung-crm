import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { __resetWebhookDedup } from '../webhook.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createSessionRepo } from '../session.js';
import { customers } from '@crm/db';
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

async function bindMarketing(env: any, seeds: any, chatId: string) {
  const db = createDb(env.DB);
  await createUsersRepo(db).update(seeds.marketing.id, { telegramChatId: chatId });
  return db;
}

async function insertCustomer(db: any, opts: {
  phone: string;
  fullName?: string | null;
  area?: string | null;
  totalLeads?: number;
  hasPurchased?: boolean;
}): Promise<string> {
  const id = newId();
  const now = Date.now();
  await db.insert(customers).values({
    id,
    phone: opts.phone,
    fullName: opts.fullName ?? null,
    area: opts.area ?? null,
    notes: null,
    firstSeenAt: now - 86400000 * 10,
    lastSeenAt: now - 86400000,
    totalLeads: opts.totalLeads ?? 0,
    hasPurchased: opts.hasPurchased ?? false,
    createdAt: now - 86400000 * 10,
    updatedAt: now - 86400000,
  });
  return id;
}

async function insertLead(db: any, seeds: any, overrides: Partial<any>) {
  const leadsRepo = createLeadsRepo(db);
  const now = Date.now();
  return leadsRepo.insertLead({
    id: newId(),
    customerId: overrides.customerId,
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

function allSendMessageBodies(fetchSpy: any): any[] {
  return fetchSpy.mock.calls
    .filter((c: any) => typeof c[0] === 'string' && c[0].includes('/sendMessage'))
    .map((c: any) => JSON.parse(c[1].body));
}

describe('customer search flow (cs.start / customer_search session / cs.cancel)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('cs.start callback creates customer_search session + sends prompt with cancel button', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 800,
      callback_query: {
        id: 'cbq-cs-start',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cs.start',
      },
    });

    // Session exists with correct key
    const session = await createSessionRepo(db).get('111');
    expect(session?.stateKey).toBe('customer_search');

    // Prompt surfaced with cancel button
    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Nhập số điện thoại');
    const buttonTexts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(buttonTexts).toContain('↩ Hủy');
  });

  it('invalid phone format keeps session and shows error hint', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start session
    await postWebhook(app, env, {
      update_id: 810,
      callback_query: {
        id: 'cbq',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cs.start',
      },
    });

    fetchSpy.mockClear();

    // Send invalid phone
    await postWebhook(app, env, {
      update_id: 811,
      message: { chat: { id: 111 }, text: 'abc', from: {} },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('không hợp lệ');

    // Session retained
    const session = await createSessionRepo(db).get('111');
    expect(session?.stateKey).toBe('customer_search');
  });

  it('valid phone matching a customer returns summary with active lead button + clears session', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');

    const custId = await insertCustomer(db, {
      phone: '0912345678',
      fullName: 'Anh Tú',
      area: 'Vĩnh Yên',
      totalLeads: 2,
      hasPurchased: false,
    });

    const now = Date.now();
    // Older lead: lost (terminal)
    await insertLead(db, seeds, {
      customerId: custId,
      status: 'lost',
      createdAt: now - 86400000 * 10,
    });
    // Newer lead: considering (active, non-terminal)
    const activeLead = await insertLead(db, seeds, {
      customerId: custId,
      status: 'considering',
      createdAt: now - 86400000,
    });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start session
    await postWebhook(app, env, {
      update_id: 820,
      callback_query: {
        id: 'cbq',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cs.start',
      },
    });

    fetchSpy.mockClear();

    // Send the phone
    await postWebhook(app, env, {
      update_id: 821,
      message: { chat: { id: 111 }, text: '0912345678', from: {} },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Anh Tú');
    expect(body.text).toContain('0912345678');
    expect(body.text).toContain('Tổng lead: 2');
    expect(body.text).toContain('Chưa'); // hasPurchased false
    // Recent leads section with both statuses
    expect(body.text).toContain('đang cân nhắc');
    expect(body.text).toContain('đã mất');

    // Active lead button present, pointing to the non-terminal lead
    const buttons = body.reply_markup.inline_keyboard.flat();
    const viewBtn = buttons.find((b: any) => b.text === '📋 Xem lead hiện tại');
    expect(viewBtn).toBeTruthy();
    expect(viewBtn.callback_data).toBe(`l.det:${activeLead.id}`);

    const texts = buttons.map((b: any) => b.text);
    expect(texts).toContain('🏠 Menu');

    // Session cleared
    const session = await createSessionRepo(db).get('111');
    expect(session).toBeNull();
  });

  it('valid phone NOT matching (sale role) shows not-found with Menu only + clears session', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start session
    await postWebhook(app, env, {
      update_id: 830,
      callback_query: {
        id: 'cbq',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cs.start',
      },
    });

    fetchSpy.mockClear();

    // Unknown phone
    await postWebhook(app, env, {
      update_id: 831,
      message: { chat: { id: 111 }, text: '0999999999', from: {} },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Không tìm thấy');
    const buttonTexts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(buttonTexts).toContain('🏠 Menu');
    // Sale should NOT see the "create lead" button
    expect(buttonTexts).not.toContain('➕ Tạo lead mới');

    // Session cleared
    const session = await createSessionRepo(db).get('111');
    expect(session).toBeNull();
  });

  it('valid phone NOT matching (marketing role) shows "Tạo lead mới" + Menu + clears session', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindMarketing(env, seeds, '222');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start session
    await postWebhook(app, env, {
      update_id: 840,
      callback_query: {
        id: 'cbq',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'cs.start',
      },
    });

    fetchSpy.mockClear();

    // Unknown phone
    await postWebhook(app, env, {
      update_id: 841,
      message: { chat: { id: 222 }, text: '0999999999', from: {} },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Không tìm thấy');
    const buttons = body.reply_markup.inline_keyboard.flat();
    const buttonTexts = buttons.map((b: any) => b.text);
    expect(buttonTexts).toContain('➕ Tạo lead mới');
    expect(buttonTexts).toContain('🏠 Menu');
    const newLeadBtn = buttons.find((b: any) => b.text === '➕ Tạo lead mới');
    expect(newLeadBtn.callback_data).toBe('nl.start');

    // Session cleared
    const session = await createSessionRepo(db).get('222');
    expect(session).toBeNull();
  });

  it('cs.cancel callback clears session and sends "Đã hủy"', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start session
    await postWebhook(app, env, {
      update_id: 850,
      callback_query: {
        id: 'cbq-start',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cs.start',
      },
    });

    // Verify session was created
    let session = await createSessionRepo(db).get('111');
    expect(session?.stateKey).toBe('customer_search');

    fetchSpy.mockClear();

    // Cancel
    await postWebhook(app, env, {
      update_id: 851,
      callback_query: {
        id: 'cbq-cancel',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cs.cancel',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Đã hủy');

    // Session cleared
    session = await createSessionRepo(db).get('111');
    expect(session).toBeNull();
  });

  it('customer with 5+ leads → only 3 most recent (by createdAt DESC) are shown', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');

    const custId = await insertCustomer(db, {
      phone: '0911223344',
      fullName: 'Bác Hùng',
      totalLeads: 5,
      hasPurchased: false,
    });

    const now = Date.now();
    // Insert 5 leads with distinct createdAt values. We'll identify the 3 most
    // recent by their status strings so we can assert which ones appear.
    await insertLead(db, seeds, {
      customerId: custId,
      status: 'lost',
      createdAt: now - 86400000 * 20, // oldest
    });
    await insertLead(db, seeds, {
      customerId: custId,
      status: 'no_answer',
      createdAt: now - 86400000 * 15,
    });
    await insertLead(db, seeds, {
      customerId: custId,
      status: 'considering', // should appear (3rd most recent)
      createdAt: now - 86400000 * 10,
    });
    await insertLead(db, seeds, {
      customerId: custId,
      status: 'visited', // should appear (2nd most recent)
      createdAt: now - 86400000 * 5,
    });
    await insertLead(db, seeds, {
      customerId: custId,
      status: 'closing', // should appear (most recent)
      createdAt: now - 86400000,
    });

    // Sanity: repo returns unordered; handler must sort.
    const repoLeads = await createCustomersRepo(db).listLeadsForCustomer(custId);
    expect(repoLeads.length).toBe(5);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start session
    await postWebhook(app, env, {
      update_id: 860,
      callback_query: {
        id: 'cbq',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cs.start',
      },
    });

    fetchSpy.mockClear();

    // Send the phone
    await postWebhook(app, env, {
      update_id: 861,
      message: { chat: { id: 111 }, text: '0911223344', from: {} },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    // Top 3 by createdAt DESC
    expect(body.text).toContain('đang chốt'); // closing
    expect(body.text).toContain('đã ghé'); // visited
    expect(body.text).toContain('đang cân nhắc'); // considering
    // Older two must NOT be listed
    expect(body.text).not.toContain('không bắt máy'); // no_answer
    expect(body.text).not.toContain('đã mất'); // lost
  });
});
