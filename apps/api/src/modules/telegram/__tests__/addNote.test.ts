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

describe('add-note flow (l.note callback + add_note:* session text)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    __resetWebhookDedup();
  });

  it('l.note callback sets add_note session and sends prompt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 400,
      callback_query: {
        id: 'cbq-note-start',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.note:${lead.id}`,
      },
    });

    // Session exists
    const session = await createSessionRepo(db).get('111');
    expect(session?.stateKey).toBe(`add_note:${lead.id}`);

    // Prompt surfaced
    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Nhập nội dung ghi chú');

    // Note not yet written
    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.saleNote).toBeNull();
  });

  it('plain text after l.note writes saleNote, clears session, and refreshes detail', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = await bindSale(env, seeds, '111');
    const lead = await createLead(db, seeds);

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    // Step 1: start the session via callback
    await postWebhook(app, env, {
      update_id: 410,
      callback_query: {
        id: 'cbq-note-start-2',
        from: { id: 111 },
        message: { chat: { id: 111 } },
        data: `l.note:${lead.id}`,
      },
    });

    // Step 2: user types the note text
    await postWebhook(app, env, {
      update_id: 411,
      message: { chat: { id: 111 }, text: 'Khách sẽ quay lại tuần sau', from: {} },
    });

    // DB-side effect: saleNote updated
    const leadsRepo = createLeadsRepo(db);
    const after = await leadsRepo.getById(lead.id);
    expect(after?.saleNote).toBe('Khách sẽ quay lại tuần sau');

    // Session cleared
    const session = await createSessionRepo(db).get('111');
    expect(session).toBeNull();

    // Success message surfaced
    const texts = allSendMessageTexts(fetchSpy);
    expect(texts.some((t) => t.includes('Đã thêm ghi chú'))).toBe(true);
  });

  it('plain text with no session falls back to "Mình không hiểu"', async () => {
    const { app, env, seeds } = await setupTestApp();
    await bindSale(env, seeds, '111');

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 420,
      message: { chat: { id: 111 }, text: 'just some random text', from: {} },
    });

    const body = lastSendMessageBody(fetchSpy);
    expect(body).not.toBeNull();
    expect(body.text).toContain('Mình không hiểu');
  });
});
