import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { __resetWebhookDedup } from '../webhook.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createSessionRepo } from '../session.js';
import { leadVehicleInterests, leads, users } from '@crm/db';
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

async function bindMarketing(env: any, seeds: any, chatId: string) {
  const db = createDb(env.DB);
  await createUsersRepo(db).update(seeds.marketing.id, { telegramChatId: chatId });
  return db;
}

async function bindSale(env: any, seeds: any, chatId: string) {
  const db = createDb(env.DB);
  await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: chatId });
  return db;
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

describe('/newlead 8-step flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('sale role gets "Bạn không có quyền"', async () => {
    const { app, env, seeds } = await setupTestApp();
    await bindSale(env, seeds, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 800,
      message: { chat: { id: 111 }, text: '/newlead', from: {} },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bạn không có quyền');

    // No session created
    const sessionRepo = createSessionRepo(createDb(env.DB));
    const session = await sessionRepo.get('111');
    expect(session).toBeNull();
  });

  it('/newlead as MKT creates session at step 1 and prompts phone', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindMarketing(env, seeds, '222');
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 810,
      message: { chat: { id: 222 }, text: '/newlead', from: {} },
    });

    const session = await sessionRepo.get<{ step: number; inputs: any }>('222');
    expect(session?.stateKey).toBe('create_lead');
    expect(session?.stateData.step).toBe(1);
    expect(session?.stateData.inputs).toEqual({});

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 1/8');
    expect(body.text).toContain('điện thoại');
  });

  it('invalid phone → error, session retained at step 1', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindMarketing(env, seeds, '222');
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 820,
      message: { chat: { id: 222 }, text: '/newlead', from: {} },
    });
    await postWebhook(app, env, {
      update_id: 821,
      message: { chat: { id: 222 }, text: 'abc', from: {} },
    });

    const session = await sessionRepo.get<{ step: number; inputs: any }>('222');
    expect(session?.stateData.step).toBe(1);
    expect(session?.stateData.inputs.phone).toBeUndefined();

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('không hợp lệ');
  });

  it('full happy path — all 8 steps create a lead assigned to the chosen sale', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindMarketing(env, seeds, '222');
    const sessionRepo = createSessionRepo(db);
    const customersRepo = createCustomersRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Step 0: /newlead
    await postWebhook(app, env, {
      update_id: 900,
      message: { chat: { id: 222 }, text: '/newlead', from: {} },
    });

    // Step 1: phone (new, non-existing customer)
    await postWebhook(app, env, {
      update_id: 901,
      message: { chat: { id: 222 }, text: '0912345678', from: {} },
    });
    let session = await sessionRepo.get<{ step: number; inputs: any }>('222');
    expect(session?.stateData.step).toBe(2);
    expect(session?.stateData.inputs.phone).toBe('+84912345678');
    let body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 2/8');

    // Step 2: name
    await postWebhook(app, env, {
      update_id: 902,
      message: { chat: { id: 222 }, text: 'Nguyễn Văn A', from: {} },
    });
    session = await sessionRepo.get('222');
    expect(session?.stateData.step).toBe(3);
    expect(session?.stateData.inputs.fullName).toBe('Nguyễn Văn A');
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 3/8');
    expect(body.text).toContain('Khu vực');

    // Step 3: skip area
    await postWebhook(app, env, {
      update_id: 903,
      callback_query: {
        id: 'cbq-903',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.skip.area',
      },
    });
    session = await sessionRepo.get('222');
    expect(session?.stateData.step).toBe(4);
    expect(session?.stateData.inputs.area).toBeNull();
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 4/8');
    // source buttons should include fb_ads
    const srcDatas = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(srcDatas).toContain('nl.src:fb_ads');

    // Step 4: pick source
    await postWebhook(app, env, {
      update_id: 904,
      callback_query: {
        id: 'cbq-904',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.src:fb_ads',
      },
    });
    session = await sessionRepo.get('222');
    expect(session?.stateData.step).toBe(5);
    expect(session?.stateData.inputs.sourceId).toBe('fb_ads');
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 5/8');

    // Step 5: priority
    await postWebhook(app, env, {
      update_id: 905,
      callback_query: {
        id: 'cbq-905',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.prio:hot',
      },
    });
    session = await sessionRepo.get('222');
    expect(session?.stateData.step).toBe(6);
    expect(session?.stateData.inputs.priority).toBe('hot');
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 6/8');

    // Step 6: toggle two vehicles on
    await postWebhook(app, env, {
      update_id: 906,
      callback_query: {
        id: 'cbq-906',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.veh:feliz-2025',
      },
    });
    await postWebhook(app, env, {
      update_id: 907,
      callback_query: {
        id: 'cbq-907',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.veh:evo-lite',
      },
    });
    session = await sessionRepo.get('222');
    expect(session?.stateData.inputs.vehicleModelIds).toEqual(['feliz-2025', 'evo-lite']);

    // Step 6 done → step 7
    await postWebhook(app, env, {
      update_id: 908,
      callback_query: {
        id: 'cbq-908',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.vdone',
      },
    });
    session = await sessionRepo.get('222');
    expect(session?.stateData.step).toBe(7);
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 7/8');

    // Step 7: pick sale
    await postWebhook(app, env, {
      update_id: 909,
      callback_query: {
        id: 'cbq-909',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: `nl.sale:${seeds.saleCs1A.id}`,
      },
    });
    session = await sessionRepo.get('222');
    expect(session?.stateData.step).toBe(8);
    expect(session?.stateData.inputs.assignToSaleId).toBe(seeds.saleCs1A.id);
    body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 8/8');
    const confirmBtns = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(confirmBtns).toContain('nl.confirm');
    expect(confirmBtns).toContain('nl.cancel');

    // Step 8: confirm → lead created
    await postWebhook(app, env, {
      update_id: 910,
      callback_query: {
        id: 'cbq-910',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.confirm',
      },
    });

    // Session cleared
    const finalSession = await sessionRepo.get('222');
    expect(finalSession).toBeNull();

    // Success message
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã tạo lead'))).toBe(true);

    // Lead exists in DB with right fields
    const customer = await customersRepo.findByPhone('+84912345678');
    expect(customer).toBeTruthy();
    expect(customer?.fullName).toBe('Nguyễn Văn A');
    const createdLeads = await db
      .select()
      .from(leads)
      .where(eq(leads.customerId, customer!.id));
    expect(createdLeads.length).toBe(1);
    const created = createdLeads[0]!;
    expect(created.sourceId).toBe('fb_ads');
    expect(created.priority).toBe('hot');
    expect(created.status).toBe('uncontacted');
    expect(created.assignedSaleId).toBe(seeds.saleCs1A.id);
    expect(created.branchId).toBe('cs1');

    // Vehicle interests inserted
    const interests = await db
      .select()
      .from(leadVehicleInterests)
      .where(eq(leadVehicleInterests.leadId, created.id));
    expect(interests.map((r) => r.vehicleModelId).sort()).toEqual(['evo-lite', 'feliz-2025']);
  });

  it('existing phone → duplicate warning; nl.dup.continue merges into existing customer', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindMarketing(env, seeds, '222');
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start
    await postWebhook(app, env, {
      update_id: 1000,
      message: { chat: { id: 222 }, text: '/newlead', from: {} },
    });

    // Existing seeded customer: phone '+84985880986' — user types raw 0985880986
    await postWebhook(app, env, {
      update_id: 1001,
      message: { chat: { id: 222 }, text: '0985880986', from: {} },
    });

    let session = await sessionRepo.get<{ step: number; inputs: any }>('222');
    expect(session?.stateData.step).toBe(1); // Still step 1 waiting for user decision
    expect(session?.stateData.inputs.phone).toBe('+84985880986');
    expect(session?.stateData.inputs.dupCustomerId).toBe(seeds.customerIds[0]);

    // Duplicate warning surfaced
    const dupBody = lastSendMessageBody(fetchSpy);
    expect(dupBody.text).toContain('Đã có khách');
    const dupBtns = dupBody.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(dupBtns).toContain('nl.dup.view');
    expect(dupBtns).toContain('nl.dup.continue');

    // Continue from dup
    await postWebhook(app, env, {
      update_id: 1002,
      callback_query: {
        id: 'cbq-1002',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.dup.continue',
      },
    });
    session = await sessionRepo.get('222');
    expect(session?.stateData.step).toBe(2);

    // Walk remaining steps
    await postWebhook(app, env, {
      update_id: 1003,
      message: { chat: { id: 222 }, text: 'Nguyễn Huy Cường', from: {} },
    });
    await postWebhook(app, env, {
      update_id: 1004,
      callback_query: {
        id: 'cbq-1004',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.skip.area',
      },
    });
    await postWebhook(app, env, {
      update_id: 1005,
      callback_query: {
        id: 'cbq-1005',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.src:zalo',
      },
    });
    await postWebhook(app, env, {
      update_id: 1006,
      callback_query: {
        id: 'cbq-1006',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.prio:warm',
      },
    });
    await postWebhook(app, env, {
      update_id: 1007,
      callback_query: {
        id: 'cbq-1007',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.vdone',
      },
    });
    await postWebhook(app, env, {
      update_id: 1008,
      callback_query: {
        id: 'cbq-1008',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: `nl.sale:${seeds.saleCs1B.id}`,
      },
    });
    await postWebhook(app, env, {
      update_id: 1009,
      callback_query: {
        id: 'cbq-1009',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.confirm',
      },
    });

    // New lead should exist on the existing customer (merge)
    const leadsForExisting = await db
      .select()
      .from(leads)
      .where(eq(leads.customerId, seeds.customerIds[0]!));
    // Two leads now: the seeded one + the new one we just made
    expect(leadsForExisting.length).toBe(2);
    const newestLead = [...leadsForExisting].sort((a, b) => b.createdAt - a.createdAt)[0];
    expect(newestLead?.sourceId).toBe('zalo');
    expect(newestLead?.priority).toBe('warm');
    expect(newestLead?.assignedSaleId).toBe(seeds.saleCs1B.id);
    expect(newestLead?.status).toBe('uncontacted');

    // Session cleared
    const finalSession = await sessionRepo.get('222');
    expect(finalSession).toBeNull();
  });

  it('nl.cancel at any step clears session', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindMarketing(env, seeds, '222');
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 1100,
      message: { chat: { id: 222 }, text: '/newlead', from: {} },
    });
    await postWebhook(app, env, {
      update_id: 1101,
      message: { chat: { id: 222 }, text: '0912345678', from: {} },
    });
    // Cancel while at step 2
    await postWebhook(app, env, {
      update_id: 1102,
      callback_query: {
        id: 'cbq-1102',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.cancel',
      },
    });

    const session = await sessionRepo.get('222');
    expect(session).toBeNull();
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã hủy'))).toBe(true);
  });

  it('promptAssign clears session and sends error when no active sales exist', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindMarketing(env, seeds, '222');
    const sessionRepo = createSessionRepo(db);

    // Deactivate every sale in DB so promptAssign falls through both lookups
    await db.update(users).set({ active: false }).where(eq(users.role, 'sale'));

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Walk through to step 6, then trigger nl.vdone → promptAssign
    await postWebhook(app, env, {
      update_id: 1300,
      message: { chat: { id: 222 }, text: '/newlead', from: {} },
    });
    await postWebhook(app, env, {
      update_id: 1301,
      message: { chat: { id: 222 }, text: '0912345678', from: {} },
    });
    await postWebhook(app, env, {
      update_id: 1302,
      message: { chat: { id: 222 }, text: 'Nguyễn Văn A', from: {} },
    });
    await postWebhook(app, env, {
      update_id: 1303,
      callback_query: {
        id: 'cbq-1303',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.skip.area',
      },
    });
    await postWebhook(app, env, {
      update_id: 1304,
      callback_query: {
        id: 'cbq-1304',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.src:fb_ads',
      },
    });
    await postWebhook(app, env, {
      update_id: 1305,
      callback_query: {
        id: 'cbq-1305',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.prio:hot',
      },
    });
    // nl.vdone → promptAssign should fail with no sales
    await postWebhook(app, env, {
      update_id: 1306,
      callback_query: {
        id: 'cbq-1306',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.vdone',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Không có Sale active');

    // Session must be cleared so user is not stuck mid-flow
    const session = await sessionRepo.get('222');
    expect(session).toBeNull();
  });

  it('nl.* callback without session sends "Phiên đã hết hạn"', async () => {
    const { app, env, seeds } = await setupTestApp();
    await bindMarketing(env, seeds, '222');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 1200,
      callback_query: {
        id: 'cbq-1200',
        from: { id: 222 },
        message: { chat: { id: 222 } },
        data: 'nl.confirm',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Phiên đã hết hạn');
  });
});
