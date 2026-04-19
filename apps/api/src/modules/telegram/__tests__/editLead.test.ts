import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { __resetWebhookDedup } from '../webhook.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createSessionRepo } from '../session.js';
import { newId } from '@crm/shared/utils/ulid';
import { leadVehicleInterests } from '@crm/db';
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

describe('edit-lead-info 3-step flow', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('l.edit:<id> creates edit_info session at step 1 and prompts for name', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 700,
      callback_query: {
        id: 'cbq-700',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.edit:${lead.id}`,
      },
    });

    const session = await sessionRepo.get<{ step: number; leadId: string; inputs: any }>('111');
    expect(session?.stateKey).toBe(`edit_info:${lead.id}`);
    expect(session?.stateData.step).toBe(1);
    expect(session?.stateData.leadId).toBe(lead.id);
    expect(session?.stateData.inputs).toEqual({});

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 1/3');
    expect(body.text).toContain('Tên');
    const btns = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(btns).toContain('ei.skip.name');
    expect(btns).toContain('ei.cancel');
  });

  it('text at step 1 sets fullName, advances to step 2, prompts area', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 710,
      callback_query: {
        id: 'cbq-710',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.edit:${lead.id}`,
      },
    });

    await postWebhook(app, env, {
      update_id: 711,
      message: { chat: { id: 111 }, text: 'New Name', from: {} },
    });

    const session = await sessionRepo.get<{ step: number; inputs: any }>('111');
    expect(session?.stateData.step).toBe(2);
    expect(session?.stateData.inputs.fullName).toBe('New Name');

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 2/3');
    expect(body.text).toContain('Khu vực');
    const btns = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(btns).toContain('ei.skip.area');
  });

  it('text at step 2 sets area, advances to step 3, shows vehicle list', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);

    // Pre-seed an initial vehicle interest so we can verify the ✓ marker
    await db.insert(leadVehicleInterests).values({
      leadId: lead.id,
      vehicleModelId: 'feliz-2025',
    });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 720,
      callback_query: {
        id: 'cbq-720',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.edit:${lead.id}`,
      },
    });
    await postWebhook(app, env, {
      update_id: 721,
      message: { chat: { id: 111 }, text: 'New Name', from: {} },
    });
    await postWebhook(app, env, {
      update_id: 722,
      message: { chat: { id: 111 }, text: 'Cầu Giấy', from: {} },
    });

    const session = await sessionRepo.get<{ step: number; inputs: any }>('111');
    expect(session?.stateData.step).toBe(3);
    expect(session?.stateData.inputs.area).toBe('Cầu Giấy');
    expect(session?.stateData.inputs.vehicleModelIds).toEqual(['feliz-2025']);

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Bước 3/3');
    // ✓ marker prefixed on feliz-2025 button
    const felizBtn = body.reply_markup.inline_keyboard
      .flat()
      .find((b: any) => b.callback_data === 'ei.veh:feliz-2025');
    expect(felizBtn).toBeDefined();
    expect(felizBtn.text).toContain('✓');
    // Non-selected button does NOT have ✓
    const otherBtn = body.reply_markup.inline_keyboard
      .flat()
      .find((b: any) => b.callback_data === 'ei.veh:evo-lite');
    expect(otherBtn).toBeDefined();
    expect(otherBtn.text).not.toContain('✓');
    // Done + Cancel buttons exist
    const btns = body.reply_markup.inline_keyboard.flat().map((b: any) => b.callback_data);
    expect(btns).toContain('ei.done');
    expect(btns).toContain('ei.cancel');
  });

  it('ei.veh toggles selection — adds when absent, removes when present', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Walk to step 3 (no initial interests, skip name + area)
    await postWebhook(app, env, {
      update_id: 730,
      callback_query: {
        id: 'cbq-730',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.edit:${lead.id}`,
      },
    });
    await postWebhook(app, env, {
      update_id: 731,
      callback_query: {
        id: 'cbq-731',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.skip.name',
      },
    });
    await postWebhook(app, env, {
      update_id: 732,
      callback_query: {
        id: 'cbq-732',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.skip.area',
      },
    });

    let session = await sessionRepo.get<{ step: number; inputs: any }>('111');
    expect(session?.stateData.step).toBe(3);
    expect(session?.stateData.inputs.vehicleModelIds).toEqual([]);

    // Toggle feliz-2025 on
    await postWebhook(app, env, {
      update_id: 733,
      callback_query: {
        id: 'cbq-733',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.veh:feliz-2025',
      },
    });
    session = await sessionRepo.get('111');
    expect(session?.stateData.inputs.vehicleModelIds).toEqual(['feliz-2025']);

    // Toggle evo-lite on
    await postWebhook(app, env, {
      update_id: 734,
      callback_query: {
        id: 'cbq-734',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.veh:evo-lite',
      },
    });
    session = await sessionRepo.get('111');
    expect(session?.stateData.inputs.vehicleModelIds).toEqual(['feliz-2025', 'evo-lite']);

    // Toggle feliz-2025 off
    await postWebhook(app, env, {
      update_id: 735,
      callback_query: {
        id: 'cbq-735',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.veh:feliz-2025',
      },
    });
    session = await sessionRepo.get('111');
    expect(session?.stateData.inputs.vehicleModelIds).toEqual(['evo-lite']);
  });

  it('ei.done persists fullName + area + vehicle changes and clears session', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);
    const customersRepo = createCustomersRepo(db);
    const leadsRepo = createLeadsRepo(db);

    // Start with one existing interest — ensure replacement works
    await db.insert(leadVehicleInterests).values({
      leadId: lead.id,
      vehicleModelId: 'evo-lite',
    });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start flow
    await postWebhook(app, env, {
      update_id: 740,
      callback_query: {
        id: 'cbq-740',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.edit:${lead.id}`,
      },
    });
    // Step 1 → type name
    await postWebhook(app, env, {
      update_id: 741,
      message: { chat: { id: 111 }, text: 'Nguyễn Văn A', from: {} },
    });
    // Step 2 → type area
    await postWebhook(app, env, {
      update_id: 742,
      message: { chat: { id: 111 }, text: 'Cầu Giấy', from: {} },
    });
    // Step 3 — current selection is ['evo-lite']; toggle it off, toggle feliz-2025 on
    await postWebhook(app, env, {
      update_id: 743,
      callback_query: {
        id: 'cbq-743',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.veh:evo-lite',
      },
    });
    await postWebhook(app, env, {
      update_id: 744,
      callback_query: {
        id: 'cbq-744',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.veh:feliz-2025',
      },
    });
    // Done
    await postWebhook(app, env, {
      update_id: 745,
      callback_query: {
        id: 'cbq-745',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.done',
      },
    });

    // Customer fields updated
    const leadRow = await leadsRepo.getById(lead.id);
    const customer = await customersRepo.getById(leadRow!.customerId);
    expect(customer?.fullName).toBe('Nguyễn Văn A');
    expect(customer?.area).toBe('Cầu Giấy');

    // Vehicle interests replaced
    const interests = await db
      .select()
      .from(leadVehicleInterests)
      .where(eq(leadVehicleInterests.leadId, lead.id));
    expect(interests.map((r) => r.vehicleModelId).sort()).toEqual(['feliz-2025']);

    // Session cleared
    const session = await sessionRepo.get('111');
    expect(session).toBeNull();

    // Confirmation sent
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã cập nhật thông tin'))).toBe(true);
  });

  it('skip all fields → ei.done produces no changes (patch is empty, DB unchanged)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);
    const customersRepo = createCustomersRepo(db);
    const leadsRepo = createLeadsRepo(db);

    // Pre-seed initial interest to verify it's NOT replaced
    await db.insert(leadVehicleInterests).values({
      leadId: lead.id,
      vehicleModelId: 'feliz-2025',
    });

    // Capture original customer values
    const initialLead = await leadsRepo.getById(lead.id);
    const initialCustomer = await customersRepo.getById(initialLead!.customerId);
    const originalName = initialCustomer!.fullName;
    const originalArea = initialCustomer!.area;
    const originalUpdatedAt = initialCustomer!.updatedAt;

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start + skip name + skip area (step 3 initializes to current interests)
    await postWebhook(app, env, {
      update_id: 750,
      callback_query: {
        id: 'cbq-750',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.edit:${lead.id}`,
      },
    });
    await postWebhook(app, env, {
      update_id: 751,
      callback_query: {
        id: 'cbq-751',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.skip.name',
      },
    });
    await postWebhook(app, env, {
      update_id: 752,
      callback_query: {
        id: 'cbq-752',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.skip.area',
      },
    });
    // Without toggling anything, click Done
    await postWebhook(app, env, {
      update_id: 753,
      callback_query: {
        id: 'cbq-753',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.done',
      },
    });

    // Customer untouched (updatedAt unchanged = no update query was issued)
    const after = await customersRepo.getById(initialLead!.customerId);
    expect(after?.fullName).toBe(originalName);
    expect(after?.area).toBe(originalArea);
    expect(after?.updatedAt).toBe(originalUpdatedAt);

    // Vehicle interests unchanged
    const interests = await db
      .select()
      .from(leadVehicleInterests)
      .where(eq(leadVehicleInterests.leadId, lead.id));
    expect(interests.map((r) => r.vehicleModelId)).toEqual(['feliz-2025']);

    // Session cleared, confirmation sent
    const session = await sessionRepo.get('111');
    expect(session).toBeNull();
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã cập nhật thông tin'))).toBe(true);
  });

  it('ei.cancel clears session and sends cancel message', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);
    const sessionRepo = createSessionRepo(db);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Start then cancel
    await postWebhook(app, env, {
      update_id: 760,
      callback_query: {
        id: 'cbq-760',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.edit:${lead.id}`,
      },
    });
    await postWebhook(app, env, {
      update_id: 761,
      callback_query: {
        id: 'cbq-761',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.cancel',
      },
    });

    const session = await sessionRepo.get('111');
    expect(session).toBeNull();
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã hủy'))).toBe(true);
  });

  it('ei.* callback without active session sends "Phiên đã hết hạn"', async () => {
    const { app, env, seeds } = await setupTestApp();
    await bindSale(env, seeds, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 770,
      callback_query: {
        id: 'cbq-770',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: 'ei.done',
      },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body.text).toContain('Phiên đã hết hạn');
  });
});
