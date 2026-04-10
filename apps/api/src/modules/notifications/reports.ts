import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { leads, users, branches, systemSettings } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { createNotificationsRepo } from './repo.js';
import { DAY_MS } from '../../lib/time.js';
import {
  formatDailyReport,
  formatCeoDailyReport,
  formatWeeklyReport,
  formatMonthlyReport,
  type DailyReportData,
  type CeoDailyReportData,
} from '@crm/telegram/templates';

async function computeMetrics(
  db: AppDb,
  branchId: string | null,
  windowStart: number,
  windowEnd: number,
) {
  const branchFilter = branchId ? eq(leads.branchId, branchId) : undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const count = async (extraFilters: any[]) => {
    const filters = branchFilter ? [branchFilter, ...extraFilters] : extraFilters;
    const result = await db
      .select({ c: sql<number>`COUNT(*)` })
      .from(leads)
      .where(filters.length > 1 ? and(...filters) : filters[0]);
    return Number(result[0]?.c ?? 0);
  };

  const newLeads = await count([gte(leads.receivedAt, windowStart), lt(leads.receivedAt, windowEnd)]);
  const closed = await count([
    eq(leads.status, 'purchased'),
    gte(leads.closedAt, windowStart),
    lt(leads.closedAt, windowEnd),
  ]);
  const hotUnresolved = await count([
    eq(leads.priority, 'hot'),
    sql`${leads.status} NOT IN ('purchased','lost','closing','deposit','installment')`,
  ]);
  const stale24h = await count([
    sql`${leads.status} NOT IN ('purchased','lost')`,
    sql`${leads.lastStatusAt} < ${Date.now() - DAY_MS}`,
  ]);
  const uncontacted = await count([eq(leads.status, 'uncontacted')]);

  return { newLeads, closed, hotUnresolved, stale24h, uncontacted };
}

export async function sendDailyReports(db: AppDb): Promise<{ sent: number }> {
  const repo = createNotificationsRepo(db);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - DAY_MS;
  const dateStr = now.toLocaleDateString('vi-VN');

  const allBranches = await db.select().from(branches).where(eq(branches.active, true));
  let sent = 0;

  for (const branch of allBranches) {
    if (!branch.telegramGroupId) continue;
    const m = await computeMetrics(db, branch.id, yesterdayStart, todayStart);
    const accepted = m.newLeads - m.uncontacted;
    const data: DailyReportData = {
      branchName: branch.name,
      date: dateStr,
      newLeadsYesterday: m.newLeads,
      closedYesterday: m.closed,
      acceptedOfNew: `${Math.max(0, accepted)}/${m.newLeads}`,
      hotUnresolved: m.hotUnresolved,
      stale24h: m.stale24h,
      uncontacted: m.uncontacted,
    };
    await repo.insert({
      type: 'daily_report_cs',
      targetChatId: branch.telegramGroupId,
      payload: formatDailyReport(data),
    });
    sent++;
  }

  // CEO report
  const ceoSetting = await db.query.systemSettings.findFirst({
    where: eq(systemSettings.key, 'ceo_group_chat_id'),
  });
  if (ceoSetting?.value) {
    const m = await computeMetrics(db, null, yesterdayStart, todayStart);
    const topSalesRaw = await db
      .select({ saleId: leads.assignedSaleId, closed: sql<number>`COUNT(*)` })
      .from(leads)
      .where(and(eq(leads.status, 'purchased'), gte(leads.closedAt, yesterdayStart), lt(leads.closedAt, todayStart)))
      .groupBy(leads.assignedSaleId)
      .orderBy(sql`COUNT(*) DESC`)
      .limit(3);

    const topSales = [];
    for (const r of topSalesRaw) {
      if (r.saleId) {
        const sale = await db.query.users.findFirst({ where: eq(users.id, r.saleId) });
        if (sale) topSales.push({ name: sale.displayName, closed: Number(r.closed) });
      }
    }

    let worstBranch: CeoDailyReportData['worstBranch'] = null;
    let maxStale = 0;
    for (const branch of allBranches) {
      const bm = await computeMetrics(db, branch.id, yesterdayStart, todayStart);
      if (bm.stale24h > maxStale) {
        maxStale = bm.stale24h;
        worstBranch = { name: branch.name, staleCount: bm.stale24h };
      }
    }

    const totalAll = await db.select({ c: sql<number>`COUNT(*)` }).from(leads);
    const totalCount = Number(totalAll[0]?.c ?? 1);
    const closeRate = totalCount > 0 ? ((m.closed / totalCount) * 100).toFixed(1) + '%' : '0%';

    await repo.insert({
      type: 'daily_report_ceo',
      targetChatId: ceoSetting.value,
      payload: formatCeoDailyReport({
        date: dateStr,
        totalNew: m.newLeads,
        totalClosed: m.closed,
        closeRate,
        topSales,
        worstBranch,
      }),
    });
    sent++;
  }

  return { sent };
}

export async function sendWeeklyReports(db: AppDb): Promise<{ sent: number }> {
  const repo = createNotificationsRepo(db);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekStart = todayStart - 7 * DAY_MS;
  const prevWeekStart = weekStart - 7 * DAY_MS;
  const weekRange = `${new Date(weekStart).toLocaleDateString('vi-VN')} - ${new Date(todayStart - DAY_MS).toLocaleDateString('vi-VN')}`;

  const allBranches = await db.select().from(branches).where(eq(branches.active, true));
  let sent = 0;

  for (const branch of allBranches) {
    if (!branch.telegramGroupId) continue;
    const m = await computeMetrics(db, branch.id, weekStart, todayStart);
    const pm = await computeMetrics(db, branch.id, prevWeekStart, weekStart);
    const rate = m.newLeads > 0 ? ((m.closed / m.newLeads) * 100).toFixed(1) + '%' : '0%';
    const prevRate = pm.newLeads > 0 ? ((pm.closed / pm.newLeads) * 100).toFixed(1) + '%' : '0%';

    const topSalesRaw = await db
      .select({ saleId: leads.assignedSaleId, closed: sql<number>`COUNT(*)` })
      .from(leads)
      .where(and(eq(leads.branchId, branch.id), eq(leads.status, 'purchased'), gte(leads.closedAt, weekStart), lt(leads.closedAt, todayStart)))
      .groupBy(leads.assignedSaleId)
      .orderBy(sql`COUNT(*) DESC`)
      .limit(3);
    const topSales = [];
    for (const r of topSalesRaw) {
      if (r.saleId) {
        const sale = await db.query.users.findFirst({ where: eq(users.id, r.saleId) });
        if (sale) topSales.push({ name: sale.displayName, closed: Number(r.closed), rate: '—' });
      }
    }

    await repo.insert({
      type: 'weekly_report_cs',
      targetChatId: branch.telegramGroupId,
      payload: formatWeeklyReport({
        branchName: branch.name, weekRange, totalLeads: m.newLeads, totalClosed: m.closed,
        closeRate: rate, prevCloseRate: prevRate, topSales, hotRemaining: m.hotUnresolved, staleRemaining: m.stale24h,
      }),
    });
    sent++;
  }

  // CEO weekly
  const ceoSetting = await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, 'ceo_group_chat_id') });
  if (ceoSetting?.value) {
    const m = await computeMetrics(db, null, weekStart, todayStart);
    const pm = await computeMetrics(db, null, prevWeekStart, weekStart);
    const rate = m.newLeads > 0 ? ((m.closed / m.newLeads) * 100).toFixed(1) + '%' : '0%';
    const prevRate = pm.newLeads > 0 ? ((pm.closed / pm.newLeads) * 100).toFixed(1) + '%' : '0%';
    await repo.insert({
      type: 'weekly_report_ceo',
      targetChatId: ceoSetting.value,
      payload: formatWeeklyReport({
        branchName: 'TOÀN HỆ THỐNG', weekRange, totalLeads: m.newLeads, totalClosed: m.closed,
        closeRate: rate, prevCloseRate: prevRate, topSales: [], hotRemaining: m.hotUnresolved, staleRemaining: m.stale24h,
      }),
    });
    sent++;
  }

  return { sent };
}

export async function sendMonthlyReports(db: AppDb): Promise<{ sent: number }> {
  const repo = createNotificationsRepo(db);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  const monthEnd = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime();
  const monthYear = `${now.getMonth()}/${now.getFullYear()}`;

  const ceoSetting = await db.query.systemSettings.findFirst({ where: eq(systemSettings.key, 'ceo_group_chat_id') });
  if (!ceoSetting?.value) return { sent: 0 };

  const m = await computeMetrics(db, null, monthStart, monthEnd);
  const pm = await computeMetrics(db, null, prevMonthStart, monthStart);
  const rate = m.newLeads > 0 ? ((m.closed / m.newLeads) * 100).toFixed(1) + '%' : '0%';
  const prevRate = pm.newLeads > 0 ? ((pm.closed / pm.newLeads) * 100).toFixed(1) + '%' : '0%';

  const allBranches = await db.select().from(branches).where(eq(branches.active, true));
  const branchBreakdown = [];
  for (const branch of allBranches) {
    const bm = await computeMetrics(db, branch.id, monthStart, monthEnd);
    const bRate = bm.newLeads > 0 ? ((bm.closed / bm.newLeads) * 100).toFixed(1) + '%' : '0%';
    branchBreakdown.push({ name: branch.name, leads: bm.newLeads, closed: bm.closed, rate: bRate });
  }

  const topSalesRaw = await db
    .select({ saleId: leads.assignedSaleId, closed: sql<number>`COUNT(*)` })
    .from(leads)
    .where(and(eq(leads.status, 'purchased'), gte(leads.closedAt, monthStart), lt(leads.closedAt, monthEnd)))
    .groupBy(leads.assignedSaleId)
    .orderBy(sql`COUNT(*) DESC`)
    .limit(5);
  const topSales = [];
  for (const r of topSalesRaw) {
    if (r.saleId) {
      const sale = await db.query.users.findFirst({ where: eq(users.id, r.saleId) });
      if (sale) topSales.push({ name: sale.displayName, closed: Number(r.closed) });
    }
  }

  await repo.insert({
    type: 'monthly_report_ceo',
    targetChatId: ceoSetting.value,
    payload: formatMonthlyReport({
      monthYear, totalLeads: m.newLeads, totalClosed: m.closed,
      closeRate: rate, prevCloseRate: prevRate, branchBreakdown, topSales, topSource: null,
    }),
  });

  return { sent: 1 };
}
