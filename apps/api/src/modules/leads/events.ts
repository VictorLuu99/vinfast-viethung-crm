import type { AppDb } from '../../lib/db.js';
import type { LeadRow } from '@crm/db';
import { createNotificationsRepo } from '../notifications/repo.js';
import { users, branches, customers, leads, leadPurchases, vehicleModels, leadSources, systemSettings, notificationLog } from '@crm/db';
import { eq, and, sql, inArray } from 'drizzle-orm';
import {
  formatLeadAssigned,
  formatLeadAssignedGroup,
  formatPurchaseCelebration,
  formatPurchaseDmSale,
  type LeadInfo,
  type SaleInfo,
} from '@crm/telegram/templates';
import { leadAssignedDmKeyboard } from '../telegram/keyboards.js';
import { encodeCallback } from '../telegram/router.js';

export interface LeadEventContext {
  db: AppDb;
  actorId: string;
  appUrl?: string;
  /** Cloudflare Workers ExecutionContext for fire-and-forget push fan-out. Optional in tests. */
  executionCtx?: { waitUntil(promise: Promise<unknown>): void };
  /** Push service. Optional in tests; defaults to no-op when absent. */
  pushService?: { notifyUser(userId: string, payload: PushPayloadShape): Promise<void> };
}

interface PushPayloadShape {
  title: string;
  body: string;
  deepLinkUrl?: string;
  tag?: string;
}

function firePush(
  ctx: LeadEventContext,
  userId: string,
  payload: PushPayloadShape,
): void {
  if (!ctx.pushService) return;
  const promise = ctx.pushService.notifyUser(userId, payload);
  if (ctx.executionCtx) {
    ctx.executionCtx.waitUntil(promise);
  } else {
    // Tests: just await/swallow.
    void promise.catch(() => {});
  }
}

async function buildLeadInfo(db: AppDb, lead: LeadRow): Promise<LeadInfo> {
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

export async function emitLeadAssigned(
  ctx: LeadEventContext,
  lead: LeadRow,
  assignedToUserId: string,
): Promise<void> {
  const sale = await ctx.db.query.users.findFirst({ where: eq(users.id, assignedToUserId) });
  if (!sale) return;

  const leadInfo = await buildLeadInfo(ctx.db, lead);
  const saleInfo: SaleInfo = { displayName: sale.displayName };
  const repo = createNotificationsRepo(ctx.db);

  // DM to the assigned sale with action buttons for quick accept / status / note flows.
  if (sale.telegramChatId) {
    const dmText = formatLeadAssigned(saleInfo, leadInfo, ctx.appUrl, lead.id);
    await repo.insert({
      type: 'lead_assigned',
      targetChatId: sale.telegramChatId,
      targetUserId: assignedToUserId,
      relatedLeadId: lead.id,
      payload: dmText,
      replyMarkup: leadAssignedDmKeyboard(lead.id),
    });
  }

  // Web Push to the assigned sale (parallel channel; best-effort).
  firePush(ctx, assignedToUserId, {
    title: 'Lead mới được giao',
    body: `${leadInfo.customerName} — ${leadInfo.customerPhone}`,
    deepLinkUrl: `/leads?id=${lead.id}`,
    tag: `lead-assigned-${lead.id}`,
  });

  // Branch group (if wired up) — short text, no inline keyboard (plain broadcast).
  if (lead.branchId) {
    const branch = await ctx.db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
    if (branch?.telegramGroupId) {
      const groupText = formatLeadAssignedGroup(saleInfo, leadInfo);
      await repo.insert({
        type: 'lead_assigned_group',
        targetChatId: branch.telegramGroupId,
        targetThreadId: branch.telegramTopicId,
        relatedLeadId: lead.id,
        payload: groupText,
      });
    }
  }
}

const PURCHASE_CELEBRATION_TYPES = [
  'purchase_celebration_cs',
  'purchase_celebration_ceo',
  'purchase_celebration_sale_dm',
] as const;

export async function emitLeadPurchased(ctx: LeadEventContext, lead: LeadRow): Promise<void> {
  // Idempotency guard: D1 has no transactions, so two concurrent close-purchase
  // calls (e.g. a Telegram update processed by two worker isolates) can both
  // pass the status check in closePurchaseService and reach this point. If any
  // purchase celebration notification already exists for this lead, skip — the
  // first winner already queued the full set.
  const existing = await ctx.db
    .select({ id: notificationLog.id })
    .from(notificationLog)
    .where(
      and(
        eq(notificationLog.relatedLeadId, lead.id),
        inArray(notificationLog.type, PURCHASE_CELEBRATION_TYPES as unknown as string[]),
      ),
    )
    .limit(1);
  if (existing.length > 0) return;

  const repo = createNotificationsRepo(ctx.db);
  const sale = lead.assignedSaleId
    ? await ctx.db.query.users.findFirst({ where: eq(users.id, lead.assignedSaleId) })
    : null;
  const saleInfo: SaleInfo = { displayName: sale?.displayName ?? 'Unknown' };
  const leadInfo = await buildLeadInfo(ctx.db, lead);

  const purchase = await ctx.db.query.leadPurchases.findFirst({
    where: eq(leadPurchases.leadId, lead.id),
  });
  const vehicle = purchase
    ? await ctx.db.query.vehicleModels.findFirst({ where: eq(vehicleModels.id, purchase.vehicleModelId) })
    : null;

  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const branchTotal = lead.branchId
    ? Number(
        (
          await ctx.db
            .select({ c: sql<number>`COUNT(*)` })
            .from(leads)
            .where(
              and(
                eq(leads.branchId, lead.branchId),
                eq(leads.status, 'purchased'),
                sql`${leads.closedAt} >= ${monthStart}`,
              ),
            )
        )[0]?.c ?? 0,
      )
    : 0;

  const text = formatPurchaseCelebration(
    saleInfo,
    leadInfo,
    vehicle?.name ?? 'Không rõ',
    purchase?.color ?? null,
    purchase?.salePrice ?? 0,
    purchase?.paymentMethod ?? 'cash',
    branchTotal,
  );

  // CS group
  if (lead.branchId) {
    const branch = await ctx.db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
    if (branch?.telegramGroupId) {
      await repo.insert({
        type: 'purchase_celebration_cs',
        targetChatId: branch.telegramGroupId,
        relatedLeadId: lead.id,
        payload: text,
      });
    }
  }

  // CEO group
  const ceoSetting = await ctx.db.query.systemSettings.findFirst({
    where: eq(systemSettings.key, 'ceo_group_chat_id'),
  });
  if (ceoSetting?.value) {
    await repo.insert({
      type: 'purchase_celebration_ceo',
      targetChatId: ceoSetting.value,
      relatedLeadId: lead.id,
      payload: text,
    });
  }

  // Personal DM to sale with their monthly total
  if (sale?.telegramChatId) {
    const saleMonthlyTotal = Number(
      (
        await ctx.db
          .select({ c: sql<number>`COUNT(*)` })
          .from(leads)
          .where(
            and(
              eq(leads.assignedSaleId, sale.id),
              eq(leads.status, 'purchased'),
              sql`${leads.closedAt} >= ${monthStart}`,
            ),
          )
      )[0]?.c ?? 0,
    );

    const dmText = formatPurchaseDmSale({
      saleName: sale.displayName,
      customerName: leadInfo.customerName,
      vehicleName: vehicle?.name ?? 'Không rõ',
      salePrice: purchase?.salePrice ?? 0,
      saleMonthlyTotal,
    });

    await repo.insert({
      type: 'purchase_celebration_sale_dm',
      targetChatId: sale.telegramChatId,
      targetUserId: sale.id,
      relatedLeadId: lead.id,
      payload: dmText,
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '📋 Báo cáo tôi', callback_data: encodeCallback('rp.me') },
            { text: '🏠 Menu', callback_data: encodeCallback('menu') },
          ],
        ],
      },
    });
  }

  // Web Push to the closing sale (parallel channel).
  if (sale) {
    firePush(ctx, sale.id, {
      title: '🎉 Chúc mừng chốt đơn!',
      body: `${leadInfo.customerName} — ${vehicle?.name ?? 'xe'}`,
      deepLinkUrl: `/leads?id=${lead.id}`,
      tag: `purchase-${lead.id}`,
    });
  }
}

export async function emitLeadMerged(
  _ctx: LeadEventContext,
  _primaryLead: LeadRow,
  _mergedLeadIds: string[],
): Promise<void> {
  // No notification for merge in MVP
}
