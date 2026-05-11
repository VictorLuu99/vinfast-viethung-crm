import { and, eq, gte, lt, inArray, sql } from 'drizzle-orm';
import { kpiTargets, orders } from '@crm/db';
import type { KpiTargetRow, KpiTargetInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createKpiRepo(db: AppDb) {
  return {
    async listTargets(opts: {
      period?: string;
      scope?: string;
      scopeId?: string;
      scopeIds?: string[];
    }): Promise<KpiTargetRow[]> {
      const conditions: any[] = [];
      if (opts.period) conditions.push(eq(kpiTargets.period, opts.period));
      if (opts.scope) conditions.push(eq(kpiTargets.scope, opts.scope));
      if (opts.scopeId) conditions.push(eq(kpiTargets.scopeId, opts.scopeId));
      if (opts.scopeIds?.length) conditions.push(inArray(kpiTargets.scopeId, opts.scopeIds));
      return db.query.kpiTargets.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        orderBy: [kpiTargets.period, kpiTargets.scope, kpiTargets.scopeId],
      });
    },

    async getById(id: string): Promise<KpiTargetRow | undefined> {
      return db.query.kpiTargets.findFirst({ where: eq(kpiTargets.id, id) });
    },

    /** Insert or update on unique constraint (period, scope, scopeId, metric). */
    async upsert(row: KpiTargetInsert): Promise<KpiTargetRow> {
      await db
        .insert(kpiTargets)
        .values(row)
        .onConflictDoUpdate({
          target: [kpiTargets.period, kpiTargets.scope, kpiTargets.scopeId, kpiTargets.metric],
          set: {
            targetValue: row.targetValue,
            updatedAt: row.updatedAt,
          },
        });
      const created = await db.query.kpiTargets.findFirst({ where: eq(kpiTargets.id, row.id) });
      if (!created) {
        // Conflict happened — fetch by unique key
        const existing = await db.query.kpiTargets.findFirst({
          where: and(
            eq(kpiTargets.period, row.period),
            eq(kpiTargets.scope, row.scope),
            eq(kpiTargets.scopeId, row.scopeId),
            eq(kpiTargets.metric, row.metric),
          ),
        });
        if (!existing) throw new Error('Upsert failed');
        return existing;
      }
      return created;
    },

    async update(id: string, patch: Partial<KpiTargetInsert>): Promise<void> {
      await db.update(kpiTargets).set(patch).where(eq(kpiTargets.id, id));
    },

    async delete(id: string): Promise<void> {
      await db.delete(kpiTargets).where(eq(kpiTargets.id, id));
    },

    /**
     * Aggregate delivered orders for given scope/ids within [start, end).
     * Returns a record: { [scopeId]: { count: number; revenue: number } }.
     */
    async computeOrderStats(
      scopeMode: 'sale' | 'branch',
      scopeIds: string[],
      start: number,
      end: number,
    ): Promise<Record<string, { count: number; revenue: number }>> {
      if (!scopeIds.length) return {};

      const scopeIdField = scopeMode === 'sale' ? orders.assignedSaleId : orders.branchId;

      const rows = await db
        .select({
          scopeId: scopeIdField,
          count: sql<number>`count(*)`,
          revenue: sql<number>`coalesce(sum(${orders.finalPrice}), 0)`,
        })
        .from(orders)
        .where(
          and(
            eq(orders.status, 'delivered'),
            gte(orders.deliveredAt, start),
            lt(orders.deliveredAt, end),
            inArray(scopeIdField, scopeIds),
          ),
        )
        .groupBy(scopeIdField);

      const result: Record<string, { count: number; revenue: number }> = {};
      for (const r of rows) {
        result[r.scopeId] = { count: Number(r.count), revenue: Number(r.revenue) };
      }
      return result;
    },
  };
}
