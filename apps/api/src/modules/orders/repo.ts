import { and, eq, lt, gte, lte, desc } from 'drizzle-orm';
import { orders, type OrderRow, type OrderInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createOrdersRepo(db: AppDb) {
  return {
    async listOrders(opts: {
      leadId?: string;
      status?: string;
      branchId?: string;
      saleId?: string;
      createdBy?: string;
      dateFrom?: number;
      dateTo?: number;
    }): Promise<OrderRow[]> {
      const conditions: any[] = [];
      if (opts.leadId) conditions.push(eq(orders.leadId, opts.leadId));
      if (opts.status) conditions.push(eq(orders.status, opts.status));
      if (opts.branchId) conditions.push(eq(orders.branchId, opts.branchId));
      if (opts.saleId) conditions.push(eq(orders.assignedSaleId, opts.saleId));
      if (opts.createdBy) conditions.push(eq(orders.createdBy, opts.createdBy));
      if (opts.dateFrom) conditions.push(gte(orders.createdAt, opts.dateFrom));
      if (opts.dateTo) conditions.push(lte(orders.createdAt, opts.dateTo));
      return db.query.orders.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        orderBy: [desc(orders.createdAt)],
        limit: 500,
      });
    },

    async getById(id: string): Promise<OrderRow | undefined> {
      return db.query.orders.findFirst({ where: eq(orders.id, id) });
    },

    async getByCode(code: string): Promise<OrderRow | undefined> {
      return db.query.orders.findFirst({ where: eq(orders.code, code) });
    },

    async getByQuoteId(quoteId: string): Promise<OrderRow | undefined> {
      return db.query.orders.findFirst({ where: eq(orders.quoteId, quoteId) });
    },

    async create(row: OrderInsert): Promise<OrderRow> {
      await db.insert(orders).values(row);
      const created = await db.query.orders.findFirst({ where: eq(orders.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },

    async update(id: string, patch: Partial<OrderInsert>): Promise<void> {
      await db.update(orders).set(patch).where(eq(orders.id, id));
    },

    async delete(id: string): Promise<void> {
      await db.delete(orders).where(eq(orders.id, id));
    },

    /** Bulk-cancel draft orders older than cutoff. Returns count affected. */
    async cancelStaleDrafts(cutoff: number): Promise<number> {
      const now = Date.now();
      const result = await db
        .update(orders)
        .set({ status: 'cancelled', cancelledAt: now, cancelReason: 'auto_stale_draft', updatedAt: now })
        .where(and(eq(orders.status, 'draft'), lt(orders.createdAt, cutoff)));
      return (result as any)?.meta?.changes ?? (result as any)?.changes ?? 0;
    },
  };
}
