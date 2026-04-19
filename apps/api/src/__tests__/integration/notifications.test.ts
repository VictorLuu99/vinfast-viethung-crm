import { describe, it, expect, vi } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { createNotificationsRepo } from '../../modules/notifications/repo.js';
import { dispatchPendingNotifications } from '../../modules/notifications/service.js';
import { notificationLog } from '@crm/db';
import { eq } from 'drizzle-orm';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

import { sendTelegramMessage } from '@crm/telegram/client';

describe('notifications', () => {
  it('inserts a pending notification', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    const id = await repo.insert({
      type: 'lead_assigned',
      targetChatId: '12345',
      payload: 'Test message',
    });
    expect(id).toBeTruthy();
    const pending = await repo.getPending();
    expect(pending.some((n) => n.id === id)).toBe(true);
  });

  it('dispatches pending and marks sent', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    await repo.insert({
      type: 'lead_assigned',
      targetChatId: '12345',
      payload: 'Hello',
    });

    (sendTelegramMessage as any).mockResolvedValue({ ok: true });
    const result = await dispatchPendingNotifications({ repo, botToken: 'test-token' });
    expect(result.sent).toBe(1);
    expect(result.failed).toBe(0);

    const remaining = await repo.getPending();
    expect(remaining).toHaveLength(0);
  });

  it('marks failed after 3 attempts', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    const id = await repo.insert({
      type: 'test_fail',
      targetChatId: '999',
      payload: 'Fail test',
    });

    (sendTelegramMessage as any).mockResolvedValue({ ok: false, error: 'chat not found' });

    for (let i = 0; i < 3; i++) {
      await dispatchPendingNotifications({ repo, botToken: 'test-token' });
    }

    const row = await db.query.notificationLog.findFirst({ where: eq(notificationLog.id, id) });
    expect(row?.status).toBe('failed');
    expect(row?.attempts).toBe(3);
  });

  it('dispatches with replyMarkup parsed from DB and passed via options', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    const keyboard = {
      inline_keyboard: [[{ text: 'Accept', callback_data: 'l.acc:abc' }]],
    };
    await repo.insert({
      type: 'lead_assigned',
      targetChatId: '12345',
      payload: 'Hello with buttons',
      replyMarkup: keyboard,
    });

    (sendTelegramMessage as any).mockClear();
    (sendTelegramMessage as any).mockResolvedValue({ ok: true });
    const result = await dispatchPendingNotifications({ repo, botToken: 'test-token' });
    expect(result.sent).toBe(1);

    expect((sendTelegramMessage as any).mock.calls.length).toBe(1);
    const [chatId, payload, token, opts] = (sendTelegramMessage as any).mock.calls[0];
    expect(chatId).toBe('12345');
    expect(payload).toBe('Hello with buttons');
    expect(token).toBe('test-token');
    expect(opts).toBeDefined();
    expect(opts.replyMarkup).toEqual(keyboard);
  });

  it('dispatches without replyMarkup when column is null', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    await repo.insert({
      type: 'lead_assigned_group',
      targetChatId: '-100999',
      payload: 'plain group broadcast',
    });

    (sendTelegramMessage as any).mockClear();
    (sendTelegramMessage as any).mockResolvedValue({ ok: true });
    await dispatchPendingNotifications({ repo, botToken: 'test-token' });

    const [, , , opts] = (sendTelegramMessage as any).mock.calls[0];
    expect(opts.replyMarkup).toBeUndefined();
  });

  it('dedup: existsRecent returns true within window', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    const leadId = seeds.leadIds[0]!;
    await repo.insert({
      type: 'lead_stale_24h',
      targetChatId: '12345',
      relatedLeadId: leadId,
      payload: 'Stale',
    });

    const exists = await repo.existsRecent('lead_stale_24h', leadId, 24 * 60 * 60 * 1000);
    expect(exists).toBe(true);

    const notExists = await repo.existsRecent('lead_stale_24h', 'nonexistent-lead-id', 24 * 60 * 60 * 1000);
    expect(notExists).toBe(false);
  });
});
