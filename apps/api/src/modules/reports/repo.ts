import { and, eq, gte, lt, inArray, sql } from 'drizzle-orm';
import { leads, users } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { DAY_MS } from '../../lib/time.js';

export interface SaleMonthlyStats {
  saleId: string;
  year: number;
  month: number;
  accepted: number;
  purchased: number;
  assigned: number;
  /** Integer percent 0-100 (rounded). 0 when assigned = 0. */
  closeRate: number;
  /** Snapshot — not month-scoped. */
  hotInProgress: number;
  /** Snapshot — not month-scoped. */
  stale24h: number;
}

export interface LeaderboardRow {
  saleId: string;
  displayName: string;
  purchased: number;
  assigned: number;
  closeRate: number;
}

export function createReportsRepo(db: AppDb) {
  return {
    /** Status distribution: count leads per status, optionally scoped by branch */
    async statusDistribution(branchId?: string) {
      const where = branchId ? eq(leads.branchId, branchId) : undefined;
      return db
        .select({
          status: leads.status,
          count: sql<number>`COUNT(*)`.as('count'),
        })
        .from(leads)
        .where(where)
        .groupBy(leads.status);
    },

    /** Source distribution: count leads per source */
    async sourceDistribution(branchId?: string) {
      const where = branchId ? eq(leads.branchId, branchId) : undefined;
      return db
        .select({
          sourceId: leads.sourceId,
          count: sql<number>`COUNT(*)`.as('count'),
        })
        .from(leads)
        .where(where)
        .groupBy(leads.sourceId);
    },

    /** Per-branch totals for comparison chart */
    async branchComparison() {
      return db
        .select({
          branchId: leads.branchId,
          total: sql<number>`COUNT(*)`.as('total'),
          closed: sql<number>`SUM(CASE WHEN ${leads.status} = 'purchased' THEN 1 ELSE 0 END)`.as('closed'),
        })
        .from(leads)
        .groupBy(leads.branchId);
    },

    /** Sales performance: per-sale breakdown */
    async salesPerformance(branchId?: string, dateFrom?: number, dateTo?: number) {
      const conditions = [];
      if (branchId) conditions.push(eq(leads.branchId, branchId));
      if (dateFrom) conditions.push(sql`${leads.createdAt} >= ${dateFrom}`);
      if (dateTo) conditions.push(sql`${leads.createdAt} <= ${dateTo}`);
      const where = conditions.length > 0 ? and(...conditions) : undefined;
      const rows = await db
        .select({
          saleId: leads.assignedSaleId,
          total: sql<number>`COUNT(*)`.as('total'),
          purchased: sql<number>`SUM(CASE WHEN ${leads.status} = 'purchased' THEN 1 ELSE 0 END)`.as('purchased'),
          closing: sql<number>`SUM(CASE WHEN ${leads.status} = 'closing' THEN 1 ELSE 0 END)`.as('closing'),
          considering: sql<number>`SUM(CASE WHEN ${leads.status} = 'considering' THEN 1 ELSE 0 END)`.as('considering'),
          visited: sql<number>`SUM(CASE WHEN ${leads.status} = 'visited' THEN 1 ELSE 0 END)`.as('visited'),
          installment: sql<number>`SUM(CASE WHEN ${leads.status} = 'installment' THEN 1 ELSE 0 END)`.as('installment'),
          deposit: sql<number>`SUM(CASE WHEN ${leads.status} = 'deposit' THEN 1 ELSE 0 END)`.as('deposit'),
          newStatus: sql<number>`SUM(CASE WHEN ${leads.status} = 'new' THEN 1 ELSE 0 END)`.as('new_status'),
          noAnswer: sql<number>`SUM(CASE WHEN ${leads.status} = 'no_answer' THEN 1 ELSE 0 END)`.as('no_answer'),
          lost: sql<number>`SUM(CASE WHEN ${leads.status} = 'lost' THEN 1 ELSE 0 END)`.as('lost'),
          uncontacted: sql<number>`SUM(CASE WHEN ${leads.status} = 'uncontacted' THEN 1 ELSE 0 END)`.as('uncontacted'),
          hasNote: sql<number>`SUM(CASE WHEN ${leads.saleNote} IS NOT NULL THEN 1 ELSE 0 END)`.as('has_note'),
        })
        .from(leads)
        .where(where)
        .groupBy(leads.assignedSaleId);

      // Enrich with sale display names
      const enriched = [];
      for (const row of rows) {
        if (!row.saleId) continue;
        const sale = await db.query.users.findFirst({ where: eq(users.id, row.saleId) });
        if (!sale) continue;
        const total = Number(row.total);
        const purchased = Number(row.purchased);
        const closeRate = total > 0 ? ((purchased / total) * 100).toFixed(1) : '0.0';
        const noteRate = total > 0 ? ((Number(row.hasNote) / total) * 100).toFixed(1) : '0.0';

        const staleCount = await db
          .select({ c: sql<number>`COUNT(*)` })
          .from(leads)
          .where(and(
            eq(leads.assignedSaleId, row.saleId!),
            sql`${leads.status} NOT IN ('purchased','lost')`,
            sql`${leads.lastStatusAt} < ${Date.now() - DAY_MS}`,
            ...(branchId ? [eq(leads.branchId, branchId)] : []),
          ));
        const staleRate = total > 0
          ? parseFloat(((Number(staleCount[0]?.c ?? 0) / total) * 100).toFixed(1))
          : 0;

        let rank: string;
        const cr = parseFloat(closeRate);
        if (cr >= 20) rank = '★★★ Xuất sắc';
        else if (cr >= 10) rank = '★★ Tốt';
        else if (cr >= 5) rank = '★ Khá';
        else rank = '⚠️ Cần cải thiện';

        enriched.push({
          saleId: row.saleId,
          displayName: sale.displayName,
          branchId: sale.branchId,
          total,
          purchased,
          closing: Number(row.closing),
          considering: Number(row.considering),
          visited: Number(row.visited),
          installment: Number(row.installment),
          deposit: Number(row.deposit),
          newStatus: Number(row.newStatus),
          noAnswer: Number(row.noAnswer),
          lost: Number(row.lost),
          uncontacted: Number(row.uncontacted),
          hasNote: Number(row.hasNote),
          closeRate: parseFloat(closeRate),
          noteRate: parseFloat(noteRate),
          staleRate,
          rank,
        });
      }

      return enriched.sort((a, b) => b.closeRate - a.closeRate);
    },

    /** Marketing performance: lead counts per marketing user */
    async marketingPerformance(branchId?: string, dateFrom?: number, dateTo?: number) {
      const conditions = [];
      if (branchId) conditions.push(eq(leads.branchId, branchId));
      if (dateFrom) conditions.push(sql`${leads.createdAt} >= ${dateFrom}`);
      if (dateTo) conditions.push(sql`${leads.createdAt} <= ${dateTo}`);

      const mktUsers = await db.select().from(users).where(eq(users.role, 'marketing'));
      if (mktUsers.length === 0) return [];

      const results = [];
      for (const mkt of mktUsers) {
        const mktConditions = [...conditions, eq(leads.createdBy, mkt.id)];
        const where = mktConditions.length > 1 ? and(...mktConditions) : mktConditions[0];
        const [row] = await db
          .select({ count: sql<number>`COUNT(*)`.as('count') })
          .from(leads)
          .where(where);
        results.push({
          userId: mkt.id,
          displayName: mkt.displayName,
          totalLeads: Number(row?.count ?? 0),
        });
      }

      return results.sort((a, b) => b.totalLeads - a.totalLeads);
    },

    /** Follow-up needed: 5 categories of leads that need attention */
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    async followUpNeeded(branchId?: string, saleId?: string) {
      const now = Date.now();
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const base = (extraWhere: any[]) => {
        const filters = [...extraWhere];
        if (branchId) filters.push(eq(leads.branchId, branchId));
        if (saleId) filters.push(eq(leads.assignedSaleId, saleId));
        return filters.length > 1 ? and(...filters) : filters[0];
      };

      const [uncontacted, stale24h, hot3d, considering7d, new14d] = await Promise.all([
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([eq(leads.status, 'uncontacted')])),
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([
          sql`${leads.status} NOT IN ('purchased','lost')`,
          sql`${leads.lastStatusAt} < ${now - DAY_MS}`,
        ])),
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([
          eq(leads.priority, 'hot'),
          sql`${leads.status} NOT IN ('purchased','lost','closing','deposit','installment')`,
          sql`${leads.lastStatusAt} < ${now - 3 * DAY_MS}`,
        ])),
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([
          eq(leads.status, 'considering'),
          sql`${leads.lastStatusAt} < ${now - 7 * DAY_MS}`,
        ])),
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([
          eq(leads.status, 'new'),
          sql`${leads.lastStatusAt} < ${now - 14 * DAY_MS}`,
        ])),
      ]);

      return {
        uncontacted: Number(uncontacted[0]?.c ?? 0),
        stale24h: Number(stale24h[0]?.c ?? 0),
        hot3d: Number(hot3d[0]?.c ?? 0),
        considering7d: Number(considering7d[0]?.c ?? 0),
        new14d: Number(new14d[0]?.c ?? 0),
      };
    },

    /**
     * Per-sale monthly stats. Month is 1-12.
     *
     * - accepted / purchased / assigned are month-scoped by their respective
     *   timestamp columns (acceptedAt / closedAt / assignedAt).
     * - closeRate = round(purchased / assigned * 100); 0 if assigned = 0.
     * - hotInProgress and stale24h are snapshots (not scoped to month).
     */
    async getSaleMonthlyStats(
      saleId: string,
      year: number,
      month: number,
    ): Promise<SaleMonthlyStats> {
      const monthStart = new Date(year, month - 1, 1).getTime();
      const monthEnd = new Date(year, month, 1).getTime();
      const now = Date.now();
      const staleThreshold = now - DAY_MS;

      const [acceptedR, purchasedR, assignedR, hotR, staleR] = await Promise.all([
        db
          .select({ c: sql<number>`COUNT(*)` })
          .from(leads)
          .where(
            and(
              eq(leads.assignedSaleId, saleId),
              gte(leads.acceptedAt, monthStart),
              lt(leads.acceptedAt, monthEnd),
            ),
          ),
        db
          .select({ c: sql<number>`COUNT(*)` })
          .from(leads)
          .where(
            and(
              eq(leads.assignedSaleId, saleId),
              eq(leads.status, 'purchased'),
              gte(leads.closedAt, monthStart),
              lt(leads.closedAt, monthEnd),
            ),
          ),
        db
          .select({ c: sql<number>`COUNT(*)` })
          .from(leads)
          .where(
            and(
              eq(leads.assignedSaleId, saleId),
              gte(leads.assignedAt, monthStart),
              lt(leads.assignedAt, monthEnd),
            ),
          ),
        db
          .select({ c: sql<number>`COUNT(*)` })
          .from(leads)
          .where(
            and(
              eq(leads.assignedSaleId, saleId),
              eq(leads.priority, 'hot'),
              sql`${leads.status} NOT IN ('purchased','lost')`,
            ),
          ),
        db
          .select({ c: sql<number>`COUNT(*)` })
          .from(leads)
          .where(
            and(
              eq(leads.assignedSaleId, saleId),
              sql`${leads.status} NOT IN ('purchased','lost')`,
              lt(leads.lastStatusAt, staleThreshold),
            ),
          ),
      ]);

      const accepted = Number(acceptedR[0]?.c ?? 0);
      const purchased = Number(purchasedR[0]?.c ?? 0);
      const assigned = Number(assignedR[0]?.c ?? 0);
      const closeRate = assigned === 0 ? 0 : Math.round((purchased / assigned) * 100);

      return {
        saleId,
        year,
        month,
        accepted,
        purchased,
        assigned,
        closeRate,
        hotInProgress: Number(hotR[0]?.c ?? 0),
        stale24h: Number(staleR[0]?.c ?? 0),
      };
    },

    /**
     * Branch leaderboard for a given month (1-12).
     *
     * Returns one row per active sale in the branch with at least one
     * assigned or purchased lead in the month. Sorted by purchased DESC,
     * then closeRate DESC.
     */
    async getBranchLeaderboard(
      branchId: string,
      year: number,
      month: number,
    ): Promise<LeaderboardRow[]> {
      const monthStart = new Date(year, month - 1, 1).getTime();
      const monthEnd = new Date(year, month, 1).getTime();

      const salesRows = await db
        .select({ id: users.id, displayName: users.displayName })
        .from(users)
        .where(
          and(eq(users.branchId, branchId), eq(users.role, 'sale'), eq(users.active, true)),
        );

      if (salesRows.length === 0) return [];

      const saleIds = salesRows.map((s) => s.id);

      const [purchasedCounts, assignedCounts] = await Promise.all([
        db
          .select({
            saleId: leads.assignedSaleId,
            c: sql<number>`COUNT(*)`,
          })
          .from(leads)
          .where(
            and(
              inArray(leads.assignedSaleId, saleIds),
              eq(leads.status, 'purchased'),
              gte(leads.closedAt, monthStart),
              lt(leads.closedAt, monthEnd),
            ),
          )
          .groupBy(leads.assignedSaleId),
        db
          .select({
            saleId: leads.assignedSaleId,
            c: sql<number>`COUNT(*)`,
          })
          .from(leads)
          .where(
            and(
              inArray(leads.assignedSaleId, saleIds),
              gte(leads.assignedAt, monthStart),
              lt(leads.assignedAt, monthEnd),
            ),
          )
          .groupBy(leads.assignedSaleId),
      ]);

      const purchasedMap = new Map<string, number>();
      for (const r of purchasedCounts) {
        if (r.saleId) purchasedMap.set(r.saleId, Number(r.c));
      }
      const assignedMap = new Map<string, number>();
      for (const r of assignedCounts) {
        if (r.saleId) assignedMap.set(r.saleId, Number(r.c));
      }

      const rows: LeaderboardRow[] = salesRows.map((s) => {
        const purchased = purchasedMap.get(s.id) ?? 0;
        const assigned = assignedMap.get(s.id) ?? 0;
        const closeRate = assigned === 0 ? 0 : Math.round((purchased / assigned) * 100);
        return { saleId: s.id, displayName: s.displayName, purchased, assigned, closeRate };
      });

      // Include only sales with activity in the month.
      const active = rows.filter((r) => r.assigned > 0 || r.purchased > 0);
      active.sort((a, b) => b.purchased - a.purchased || b.closeRate - a.closeRate);
      return active;
    },
  };
}
