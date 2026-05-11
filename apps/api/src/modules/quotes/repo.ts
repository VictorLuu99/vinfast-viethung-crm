import { and, eq, lt, desc } from 'drizzle-orm';
import { quotes, type QuoteRow, type QuoteInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createQuotesRepo(db: AppDb) {
  return {
    async listQuotes(opts: {
      leadId?: string;
      status?: string;
      branchId?: string;
      createdBy?: string;
    }): Promise<QuoteRow[]> {
      const conditions: any[] = [];
      if (opts.leadId) conditions.push(eq(quotes.leadId, opts.leadId));
      if (opts.status) conditions.push(eq(quotes.status, opts.status));
      if (opts.branchId) conditions.push(eq(quotes.branchId, opts.branchId));
      if (opts.createdBy) conditions.push(eq(quotes.createdBy, opts.createdBy));
      return db.query.quotes.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        orderBy: [desc(quotes.createdAt)],
        limit: 500,
      });
    },

    async getById(id: string): Promise<QuoteRow | undefined> {
      return db.query.quotes.findFirst({ where: eq(quotes.id, id) });
    },

    async getByCode(code: string): Promise<QuoteRow | undefined> {
      return db.query.quotes.findFirst({ where: eq(quotes.code, code) });
    },

    async create(row: QuoteInsert): Promise<QuoteRow> {
      await db.insert(quotes).values(row);
      const created = await db.query.quotes.findFirst({ where: eq(quotes.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },

    async update(id: string, patch: Partial<QuoteInsert>): Promise<void> {
      await db.update(quotes).set(patch).where(eq(quotes.id, id));
    },

    async delete(id: string): Promise<void> {
      await db.delete(quotes).where(eq(quotes.id, id));
    },

    async expireDue(now: number): Promise<number> {
      const result = await db
        .update(quotes)
        .set({ status: 'expired', updatedAt: now })
        .where(and(eq(quotes.status, 'sent'), lt(quotes.validUntil, now)));
      return (result as any)?.meta?.changes ?? (result as any)?.changes ?? 0;
    },
  };
}
