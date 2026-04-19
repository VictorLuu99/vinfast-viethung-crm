import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { branches, leads, notificationLog, users } from '@crm/db';
import { eq } from 'drizzle-orm';
import { emitLeadAssigned, type LeadEventContext } from '../../modules/leads/events.js';

describe('emitLeadAssigned', () => {
  it('inserts DM with replyMarkup and branch-group noti (no keyboard) when both are available', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    // Sale has a Telegram DM chatId.
    await db
      .update(users)
      .set({ telegramChatId: '111222333' })
      .where(eq(users.id, seeds.saleCs1A.id));

    // Branch has a group chatId + topic.
    await db
      .update(branches)
      .set({ telegramGroupId: '-1001234567890', telegramTopicId: 42 })
      .where(eq(branches.id, 'cs1'));

    const leadId = seeds.leadIds[0]!;
    const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
    expect(lead).toBeDefined();

    const ctx: LeadEventContext = { db, actorId: seeds.adminCs1.id, appUrl: 'https://crm.test' };
    await emitLeadAssigned(ctx, lead!, seeds.saleCs1A.id);

    const notis = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.relatedLeadId, leadId));

    const dm = notis.find((n) => n.type === 'lead_assigned');
    const group = notis.find((n) => n.type === 'lead_assigned_group');

    expect(dm).toBeDefined();
    expect(dm?.targetChatId).toBe('111222333');
    expect(dm?.targetUserId).toBe(seeds.saleCs1A.id);
    expect(dm?.replyMarkup).toBeTruthy();
    const parsedKb = JSON.parse(dm!.replyMarkup as string) as {
      inline_keyboard: Array<Array<{ text: string; callback_data?: string }>>;
    };
    expect(Array.isArray(parsedKb.inline_keyboard)).toBe(true);
    // Sanity-check: first button is "Tiếp nhận" (accept) for this lead.
    const firstBtn = parsedKb.inline_keyboard[0]?.[0];
    expect(firstBtn?.text).toContain('Tiếp nhận');
    expect(firstBtn?.callback_data).toContain(leadId);

    expect(group).toBeDefined();
    expect(group?.targetChatId).toBe('-1001234567890');
    expect(group?.targetThreadId).toBe(42);
    expect(group?.replyMarkup).toBeNull();
    // Short template — no full "Lead mới được giao cho bạn" block.
    expect(group?.payload).not.toContain('Lead mới được giao cho bạn');
    expect(group?.payload).toContain('Lead mới');
  });

  it('skips DM when sale has no telegramChatId but still notifies branch group', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    // Branch group only; saleCs1A.telegramChatId left as null.
    await db
      .update(branches)
      .set({ telegramGroupId: '-100999' })
      .where(eq(branches.id, 'cs1'));

    const leadId = seeds.leadIds[0]!;
    const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
    const ctx: LeadEventContext = { db, actorId: seeds.adminCs1.id };
    await emitLeadAssigned(ctx, lead!, seeds.saleCs1A.id);

    const notis = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.relatedLeadId, leadId));
    expect(notis.find((n) => n.type === 'lead_assigned')).toBeUndefined();
    const group = notis.find((n) => n.type === 'lead_assigned_group');
    expect(group).toBeDefined();
    expect(group?.targetChatId).toBe('-100999');
  });

  it('skips branch-group noti when branch has no telegramGroupId', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    await db
      .update(users)
      .set({ telegramChatId: '111222333' })
      .where(eq(users.id, seeds.saleCs1A.id));
    // branches.cs1.telegramGroupId stays null from seed.

    const leadId = seeds.leadIds[0]!;
    const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
    const ctx: LeadEventContext = { db, actorId: seeds.adminCs1.id };
    await emitLeadAssigned(ctx, lead!, seeds.saleCs1A.id);

    const notis = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.relatedLeadId, leadId));
    expect(notis.find((n) => n.type === 'lead_assigned_group')).toBeUndefined();
    const dm = notis.find((n) => n.type === 'lead_assigned');
    expect(dm).toBeDefined();
    expect(dm?.replyMarkup).toBeTruthy();
  });
});
