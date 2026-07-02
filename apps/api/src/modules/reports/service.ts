import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';
import { computeMetrics } from '../../lib/metrics.js';
import { createReportsRepo } from './repo.js';
import { DAY_MS } from '../../lib/time.js';
import { branches } from '@crm/db';

function scopeBranch(actor: AuthedUser, requestedBranchId?: string): string | undefined {
  // Sale and admin are auto-scoped to own branch
  if (actor.role === 'admin' || actor.role === 'sale') {
    return actor.branchId ?? undefined;
  }
  return requestedBranchId; // super_admin + marketing can pass any branch or undefined (all)
}

function scopeSale(actor: AuthedUser): string | undefined {
  return actor.role === 'sale' ? actor.id : undefined;
}

export async function getDashboard(
  db: AppDb,
  actor: AuthedUser,
  query: { branchId?: string; dateFrom?: number; dateTo?: number },
) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor, query.branchId);

  // No date filter → all-time totals, consistent with the charts below.
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const hasRange = query.dateFrom !== undefined || query.dateTo !== undefined;
  const dateFrom = hasRange ? (query.dateFrom ?? 0) : null;
  const dateTo = hasRange ? (query.dateTo ?? todayStart + DAY_MS) : null;

  const totals = await computeMetrics(db, branchId ?? null, dateFrom, dateTo);

  const closeRate =
    totals.newLeads > 0 ? ((totals.closed / totals.newLeads) * 100).toFixed(1) : '0';

  const statusDist = await repo.statusDistribution(branchId);
  const sourceDist = await repo.sourceDistribution(branchId);
  const branchComp =
    actor.role === 'super_admin' || actor.role === 'marketing' || actor.role === 'admin'
      ? await repo.branchComparison()
      : [];

  // Enrich branches
  const allBranches = await db.select().from(branches);
  const branchMap = new Map(allBranches.map((b) => [b.id, b]));
  const enrichedBranches = branchComp.map((bc) => ({
    branchId: bc.branchId,
    branchName: branchMap.get(bc.branchId ?? '')?.name ?? bc.branchId,
    total: Number(bc.total),
    closed: Number(bc.closed),
    closeRate:
      Number(bc.total) > 0
        ? parseFloat(((Number(bc.closed) / Number(bc.total)) * 100).toFixed(1))
        : 0,
  }));

  const followUp = await repo.followUpNeeded(branchId, scopeSale(actor));

  return {
    totals: {
      totalLeads: totals.newLeads,
      closed: totals.closed,
      closeRate: parseFloat(closeRate),
      hotUnresolved: totals.hotUnresolved,
      stale24h: totals.stale24h,
      uncontacted: totals.uncontacted,
    },
    statusDistribution: statusDist.map((s) => ({ status: s.status, count: Number(s.count) })),
    sourceDistribution: sourceDist.map((s) => ({ sourceId: s.sourceId, count: Number(s.count) })),
    branchComparison: enrichedBranches.sort((a, b) => b.closeRate - a.closeRate),
    followUp,
  };
}

export async function getSalesPerformance(
  db: AppDb,
  actor: AuthedUser,
  query: { branchId?: string; dateFrom?: number; dateTo?: number },
) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor, query.branchId);
  return repo.salesPerformance(branchId, query.dateFrom, query.dateTo);
}

export async function getLeaderboard(db: AppDb, _actor: AuthedUser) {
  const repo = createReportsRepo(db);
  return repo.salesPerformance(undefined); // global
}

export async function getFollowUpNeeded(db: AppDb, actor: AuthedUser) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor);
  const saleId = scopeSale(actor);
  return repo.followUpNeeded(branchId, saleId);
}

export async function getMarketingPerformance(
  db: AppDb,
  actor: AuthedUser,
  query: { branchId?: string; dateFrom?: number; dateTo?: number },
) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor, query.branchId);
  return repo.marketingPerformance(branchId, query.dateFrom, query.dateTo);
}

export async function getStaleLeads(db: AppDb, actor: AuthedUser) {
  const repo = createReportsRepo(db);
  return repo.followUpNeeded(scopeBranch(actor), scopeSale(actor));
}

export async function getSaleMonthlyStats(
  db: AppDb,
  _actor: AuthedUser,
  saleId: string,
  year: number,
  month: number,
) {
  const repo = createReportsRepo(db);
  return repo.getSaleMonthlyStats(saleId, year, month);
}

export async function getBranchLeaderboard(
  db: AppDb,
  _actor: AuthedUser,
  branchId: string,
  year: number,
  month: number,
) {
  const repo = createReportsRepo(db);
  return repo.getBranchLeaderboard(branchId, year, month);
}
