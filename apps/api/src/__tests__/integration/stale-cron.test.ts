import { describe, it, expect, vi } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { leads, users, notificationLog } from '@crm/db';
import { eq } from 'drizzle-orm';
import { checkStaleLeads, checkHotLeads } from '../../modules/notifications/stale.js';
import { DAY_MS } from '../../lib/time.js';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

describe('stale lead check', () => {
  it('detects lead with lastStatusAt > 24h and inserts notification', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    // Make the seeded lead stale
    await db
      .update(leads)
      .set({ lastStatusAt: Date.now() - 3 * DAY_MS })
      .where(eq(leads.id, seeds.leadIds[0]!));

    // Give the sale a telegram chat id
    await db
      .update(users)
      .set({ telegramChatId: '111222333' })
      .where(eq(users.id, seeds.saleCs1A.id));

    const result = await checkStaleLeads(db);
    expect(result.alerted).toBe(1);

    const notis = await db.select().from(notificationLog);
    const staleNoti = notis.find((n) => n.type === 'lead_stale_24h');
    expect(staleNoti).toBeDefined();
    expect(staleNoti?.targetChatId).toBe('111222333');
    expect(staleNoti?.relatedLeadId).toBe(seeds.leadIds[0]!);
  });

  it('dedup: does not alert same lead twice within 24h', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    await db
      .update(leads)
      .set({ lastStatusAt: Date.now() - 3 * DAY_MS })
      .where(eq(leads.id, seeds.leadIds[0]!));

    await db
      .update(users)
      .set({ telegramChatId: '111222333' })
      .where(eq(users.id, seeds.saleCs1A.id));

    await checkStaleLeads(db);
    const r2 = await checkStaleLeads(db);
    expect(r2.alerted).toBe(0);
  });

  it('checkHotLeads detects hot lead > 3 days and escalates to admin', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    // Seeded lead is already priority='hot' and status='considering'
    await db
      .update(leads)
      .set({ lastStatusAt: Date.now() - 4 * DAY_MS })
      .where(eq(leads.id, seeds.leadIds[0]!));

    await db
      .update(users)
      .set({ telegramChatId: '111222333' })
      .where(eq(users.id, seeds.saleCs1A.id));
    await db
      .update(users)
      .set({ telegramChatId: '444555666' })
      .where(eq(users.id, seeds.adminCs1.id));

    const result = await checkHotLeads(db);
    expect(result.alerted).toBe(1);

    const notis = await db.select().from(notificationLog);
    const hot3d = notis.filter((n) => n.type === 'lead_hot_3d');
    const hot3dAdmin = notis.filter((n) => n.type === 'lead_hot_3d_admin');
    expect(hot3d.length).toBeGreaterThanOrEqual(1);
    expect(hot3dAdmin.length).toBeGreaterThanOrEqual(1);
    expect(hot3dAdmin[0]?.targetChatId).toBe('444555666');
  });
});
