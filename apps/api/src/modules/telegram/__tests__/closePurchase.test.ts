import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { __resetWebhookDedup } from '../webhook.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createSessionRepo } from '../session.js';
import { newId } from '@crm/shared/utils/ulid';
import { parsePriceInput } from '../handlers/closePurchase.js';
import { leadPurchases } from '@crm/db';
import { eq } from 'drizzle-orm';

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

function sendMessageBodies(fetchSpy: any): any[] {
  return fetchSpy.mock.calls
    .filter((c: any) => typeof c[0] === 'string' && c[0].includes('/sendMessage'))
    .map((c: any) => JSON.parse(c[1].body));
}

describe('parsePriceInput', () => {
  it('parses "42000000"', () => expect(parsePriceInput('42000000')).toBe(42_000_000));
  it('parses "42tr"', () => expect(parsePriceInput('42tr')).toBe(42_000_000));
  it('parses "42 tr"', () => expect(parsePriceInput('42 tr')).toBe(42_000_000));
  it('parses "42 triệu"', () => expect(parsePriceInput('42 triệu')).toBe(42_000_000));
  it('parses "42 trieu"', () => expect(parsePriceInput('42 trieu')).toBe(42_000_000));
  it('parses "42.5tr" → 42500000', () => expect(parsePriceInput('42.5tr')).toBe(42_500_000));
  it('parses "42,5tr" → 42500000', () => expect(parsePriceInput('42,5tr')).toBe(42_500_000));
  it('rejects too low', () => expect(parsePriceInput('1000')).toBeNull());
  it('rejects too high', () => expect(parsePriceInput('6000000000')).toBeNull());
  it('rejects garbage', () => expect(parsePriceInput('abc')).toBeNull());
  it('rejects negative', () => expect(parsePriceInput('-42tr')).toBeNull());
  it('rejects empty', () => expect(parsePriceInput('')).toBeNull());
  it('rejects mixed letters', () => expect(parsePriceInput('42tr abc')).toBeNull());
});

describe('close-purchase 6-step flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('full happy path — all 6 steps transition correctly to purchased', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);
    const leadsRepo = createLeadsRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // === Step 0: l.close → starts session at step 1 ===
    await postWebhook(app, env, {
      update_id: 500,
      callback_query: {
        id: 'cbq-500',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.close:${lead.id}`,
      },
    });

    let session = await sessionRepo.get<{ step: number; leadId: string; inputs: any }>('111');
    expect(session?.stateKey).toBe(`close_purchase:${lead.id}`);
    expect(session?.stateData.step).toBe(1);
    let body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 1/6');
    const btnDatas1 = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(btnDatas1.some((d: string) => d?.startsWith('cp.veh:'))).toBe(true);

    // === Step 1 → 2: pick vehicle ===
    await postWebhook(app, env, {
      update_id: 501,
      callback_query: {
        id: 'cbq-501',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.veh:feliz-2025',
      },
    });

    session = await sessionRepo.get('111');
    expect(session?.stateData.step).toBe(2);
    expect(session?.stateData.inputs.vehicleModelId).toBe('feliz-2025');
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 2/6');

    // === Step 2 → 3: pick color ===
    await postWebhook(app, env, {
      update_id: 502,
      callback_query: {
        id: 'cbq-502',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.color:Đỏ',
      },
    });

    session = await sessionRepo.get('111');
    expect(session?.stateData.step).toBe(3);
    expect(session?.stateData.inputs.color).toBe('Đỏ');
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 3/6');

    // === Step 3 → 4: enter price ===
    await postWebhook(app, env, {
      update_id: 503,
      message: { chat: { id: 111 }, text: '42000000', from: {} },
    });

    session = await sessionRepo.get('111');
    expect(session?.stateData.step).toBe(4);
    expect(session?.stateData.inputs.salePrice).toBe(42_000_000);
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 4/6');

    // === Step 4 → 5: pick payment ===
    await postWebhook(app, env, {
      update_id: 504,
      callback_query: {
        id: 'cbq-504',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.pay:cash',
      },
    });

    session = await sessionRepo.get('111');
    expect(session?.stateData.step).toBe(5);
    expect(session?.stateData.inputs.paymentMethod).toBe('cash');
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 5/6');

    // === Step 5 → 6: skip invoice ===
    await postWebhook(app, env, {
      update_id: 505,
      callback_query: {
        id: 'cbq-505',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.inv.skip',
      },
    });

    session = await sessionRepo.get('111');
    expect(session?.stateData.step).toBe(6);
    expect(session?.stateData.inputs.invoiceNumber).toBeNull();
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 6/6');
    // Confirm keyboard should exist
    const confirmBtns = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(confirmBtns).toContain('cp.confirm');
    expect(confirmBtns).toContain('cp.cancel');

    // === Confirm → lead purchased ===
    await postWebhook(app, env, {
      update_id: 506,
      callback_query: {
        id: 'cbq-506',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.confirm',
      },
    });

    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('purchased');
    expect(after?.closedAt).not.toBeNull();

    // Purchase row written
    const purchase = await db
      .select()
      .from(leadPurchases)
      .where(eq(leadPurchases.leadId, lead.id))
      .limit(1);
    expect(purchase.length).toBe(1);
    expect(purchase[0]?.vehicleModelId).toBe('feliz-2025');
    expect(purchase[0]?.color).toBe('Đỏ');
    expect(purchase[0]?.salePrice).toBe(42_000_000);
    expect(purchase[0]?.paymentMethod).toBe('cash');
    expect(purchase[0]?.invoiceNumber).toBeNull();

    // Session cleared
    const finalSession = await sessionRepo.get('111');
    expect(finalSession).toBeNull();

    // Success message surfaced
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Chốt xe thành công'))).toBe(true);
  });

  it('cp.cancel at any step clears session and sends "Đã hủy"', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start the flow
    await postWebhook(app, env, {
      update_id: 510,
      callback_query: {
        id: 'cbq-510',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.close:${lead.id}`,
      },
    });

    // Advance to step 2
    await postWebhook(app, env, {
      update_id: 511,
      callback_query: {
        id: 'cbq-511',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.veh:feliz-2025',
      },
    });

    // Cancel
    await postWebhook(app, env, {
      update_id: 512,
      callback_query: {
        id: 'cbq-512',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.cancel',
      },
    });

    // Session cleared
    const session = await sessionRepo.get('111');
    expect(session).toBeNull();

    // Cancel message
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã hủy chốt xe'))).toBe(true);

    // Lead untouched
    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.status).toBe('considering');
  });

  it('bad price input stays in step 3 with error hint', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Walk to step 3
    await postWebhook(app, env, {
      update_id: 520,
      callback_query: {
        id: 'cbq-520',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.close:${lead.id}`,
      },
    });
    await postWebhook(app, env, {
      update_id: 521,
      callback_query: {
        id: 'cbq-521',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.veh:feliz-2025',
      },
    });
    await postWebhook(app, env, {
      update_id: 522,
      callback_query: {
        id: 'cbq-522',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.color:__skip__',
      },
    });

    const mid = await sessionRepo.get<{ step: number; inputs: any }>('111');
    expect(mid?.stateData.step).toBe(3);
    expect(mid?.stateData.inputs.color).toBeNull();

    // Bad price
    await postWebhook(app, env, {
      update_id: 523,
      message: { chat: { id: 111 }, text: 'xin chào', from: {} },
    });

    // Still step 3, no salePrice set
    const after = await sessionRepo.get<{ step: number; inputs: any }>('111');
    expect(after?.stateData.step).toBe(3);
    expect(after?.stateData.inputs.salePrice).toBeUndefined();

    // Error hint in last message
    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Giá không hợp lệ');
  });

  it('invoice text input goes to step 6 with the entered number', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Walk all the way to step 5
    await postWebhook(app, env, {
      update_id: 530,
      callback_query: {
        id: 'cbq-530',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.close:${lead.id}`,
      },
    });
    await postWebhook(app, env, {
      update_id: 531,
      callback_query: {
        id: 'cbq-531',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.veh:feliz-2025',
      },
    });
    await postWebhook(app, env, {
      update_id: 532,
      callback_query: {
        id: 'cbq-532',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.color:Xanh',
      },
    });
    await postWebhook(app, env, {
      update_id: 533,
      message: { chat: { id: 111 }, text: '42.5tr', from: {} },
    });
    await postWebhook(app, env, {
      update_id: 534,
      callback_query: {
        id: 'cbq-534',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.pay:installment',
      },
    });

    // Type invoice number
    await postWebhook(app, env, {
      update_id: 535,
      message: { chat: { id: 111 }, text: 'HD-2026-001', from: {} },
    });

    const session = await sessionRepo.get<{ step: number; inputs: any }>('111');
    expect(session?.stateData.step).toBe(6);
    expect(session?.stateData.inputs.invoiceNumber).toBe('HD-2026-001');
    expect(session?.stateData.inputs.salePrice).toBe(42_500_000);
    expect(session?.stateData.inputs.paymentMethod).toBe('installment');

    // Confirm keyboard shown
    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 6/6');
    expect(body.text).toContain('HD-2026-001');

    // Confirm — lead should close with the invoice number
    await postWebhook(app, env, {
      update_id: 536,
      callback_query: {
        id: 'cbq-536',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.confirm',
      },
    });

    const purchase = await db
      .select()
      .from(leadPurchases)
      .where(eq(leadPurchases.leadId, lead.id))
      .limit(1);
    expect(purchase[0]?.invoiceNumber).toBe('HD-2026-001');
    expect(purchase[0]?.color).toBe('Xanh');
    expect(purchase[0]?.salePrice).toBe(42_500_000);
    expect(purchase[0]?.paymentMethod).toBe('installment');
  });

  it('cp callback without active session sends "Phiên đã hết hạn"', async () => {
    const { app, env, seeds } = await setupTestApp();
    await bindSale(env, seeds, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 540,
      callback_query: {
        id: 'cbq-540',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'cp.confirm',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Phiên đã hết hạn');
  });
});
