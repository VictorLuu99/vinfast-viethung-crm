import { and, asc, eq, lt, sql } from 'drizzle-orm';
import { leads, users, branches, customers, leadSources } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { createNotificationsRepo } from './repo.js';
import { DAY_MS } from '../../lib/time.js';
import {
  formatStale24h,
  formatStale24hGroup,
  formatHot3d,
  formatHot3dAdmin,
  type LeadInfo,
  type SaleInfo,
} from '@crm/telegram/templates';
import {
  staleReminderDmKeyboard,
  hotLeadAdminEscalateKeyboard,
} from '../telegram/keyboards.js';

const TERMINAL_STATUSES = ['purchased', 'lost'];
const HOT_EXCLUDED_STATUSES = ['purchased', 'lost', 'closing', 'deposit', 'installment'];

// Each alerted lead costs ~7–9 D1 queries; a single Worker invocation caps at ~1000
// subrequests. Cap how many leads we alert per cron tick (oldest-first) so a large backlog
// can never overflow the limit. existsRecent() dedupes within 24h, so remaining leads are
// alerted on subsequent ticks without duplicating. Stale + hot run in the same */15 invocation.
const MAX_LEADS_PER_RUN = 40;

async function buildLeadInfo(db: AppDb, lead: typeof leads.$inferSelect): Promise<LeadInfo> {
  const customer = await db.query.customers.findFirst({ where: eq(customers.id, lead.customerId) });
  let sourceName: string | null = null;
  if (lead.sourceId) {
    const src = await db.query.leadSources.findFirst({ where: eq(leadSources.id, lead.sourceId) });
    sourceName = src?.name ?? null;
  }
  return {
    customerName: customer?.fullName ?? 'Chưa có tên',
    customerPhone: customer?.phone ?? '',
    customerArea: customer?.area ?? null,
    sourceName,
    priority: lead.priority,
    vehicleNames: [],
  };
}

export async function checkStaleLeads(db: AppDb, _appUrl?: string): Promise<{ alerted: number }> {
  const repo = createNotificationsRepo(db);
  const cutoff = Date.now() - DAY_MS;

  const staleLeads = await db
    .select()
    .from(leads)
    .where(
      and(
        sql`${leads.status} NOT IN ('purchased', 'lost')`,
        lt(leads.lastStatusAt, cutoff),
        sql`${leads.assignedSaleId} IS NOT NULL`,
      ),
    )
    .orderBy(asc(leads.lastStatusAt))
    .limit(MAX_LEADS_PER_RUN);

  let alerted = 0;

  for (const lead of staleLeads) {
    const exists = await repo.existsRecent('lead_stale_24h', lead.id, DAY_MS);
    if (exists) continue;

    const sale = await db.query.users.findFirst({ where: eq(users.id, lead.assignedSaleId!) });
    if (!sale) continue;

    const saleInfo: SaleInfo = { displayName: sale.displayName };
    const leadInfo = await buildLeadInfo(db, lead);
    const days = Math.floor((Date.now() - lead.lastStatusAt) / DAY_MS);

    if (sale.telegramChatId) {
      await repo.insert({
        type: 'lead_stale_24h',
        targetChatId: sale.telegramChatId,
        targetUserId: sale.id,
        relatedLeadId: lead.id,
        payload: formatStale24h(saleInfo, leadInfo, days),
        replyMarkup: staleReminderDmKeyboard(lead.id),
      });
    }

    if (lead.branchId) {
      const branch = await db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
      if (branch?.telegramGroupId) {
        // Group message: plain text broadcast, no inline keyboard.
        await repo.insert({
          type: 'lead_stale_24h_group',
          targetChatId: branch.telegramGroupId,
          targetThreadId: branch.telegramTopicId,
          relatedLeadId: lead.id,
          payload: formatStale24hGroup(saleInfo, leadInfo, days),
        });
      }
    }

    alerted++;
  }

  return { alerted };
}

export async function checkHotLeads(db: AppDb, appUrl?: string): Promise<{ alerted: number }> {
  const repo = createNotificationsRepo(db);
  const cutoff = Date.now() - 3 * DAY_MS;

  const hotLeads = await db
    .select()
    .from(leads)
    .where(
      and(
        eq(leads.priority, 'hot'),
        sql`${leads.status} NOT IN ('purchased', 'lost', 'closing', 'deposit', 'installment')`,
        lt(leads.lastStatusAt, cutoff),
        sql`${leads.assignedSaleId} IS NOT NULL`,
      ),
    )
    .orderBy(asc(leads.lastStatusAt))
    .limit(MAX_LEADS_PER_RUN);

  let alerted = 0;

  for (const lead of hotLeads) {
    const exists = await repo.existsRecent('lead_hot_3d', lead.id, DAY_MS);
    if (exists) continue;

    const sale = await db.query.users.findFirst({ where: eq(users.id, lead.assignedSaleId!) });
    if (!sale) continue;

    const saleInfo: SaleInfo = { displayName: sale.displayName };
    const leadInfo = await buildLeadInfo(db, lead);
    const days = Math.floor((Date.now() - lead.lastStatusAt) / DAY_MS);

    if (sale.telegramChatId) {
      await repo.insert({
        type: 'lead_hot_3d',
        targetChatId: sale.telegramChatId,
        targetUserId: sale.id,
        relatedLeadId: lead.id,
        payload: formatHot3d(saleInfo, leadInfo, days),
        replyMarkup: staleReminderDmKeyboard(lead.id),
      });
    }

    if (lead.branchId) {
      const admins = await db
        .select()
        .from(users)
        .where(and(eq(users.role, 'admin'), eq(users.branchId, lead.branchId), eq(users.active, true)));
      for (const admin of admins) {
        if (admin.telegramChatId) {
          await repo.insert({
            type: 'lead_hot_3d_admin',
            targetChatId: admin.telegramChatId,
            targetUserId: admin.id,
            relatedLeadId: lead.id,
            payload: formatHot3dAdmin(saleInfo, leadInfo, days),
            replyMarkup: hotLeadAdminEscalateKeyboard(lead.id, appUrl),
          });
        }
      }

      const branch = await db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
      if (branch?.telegramGroupId) {
        // Group message: plain text broadcast, no inline keyboard.
        await repo.insert({
          type: 'lead_hot_3d_group',
          targetChatId: branch.telegramGroupId,
          targetThreadId: branch.telegramTopicId,
          relatedLeadId: lead.id,
          payload: formatHot3d(saleInfo, leadInfo, days),
        });
      }
    }

    alerted++;
  }

  return { alerted };
}
