import { eq } from 'drizzle-orm';
import { customers, leads, type CustomerRow, type CustomerInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createCustomersRepo(db: AppDb) {
  return {
    async findByPhone(phone: string): Promise<CustomerRow | undefined> {
      return db.query.customers.findFirst({ where: eq(customers.phone, phone) });
    },
    async getById(id: string): Promise<CustomerRow | undefined> {
      return db.query.customers.findFirst({ where: eq(customers.id, id) });
    },
    async upsertByPhone(
      phone: string,
      defaults: Omit<CustomerInsert, 'id' | 'phone'>,
      newId: string,
    ): Promise<{ customer: CustomerRow; isNew: boolean }> {
      const existing = await db.query.customers.findFirst({ where: eq(customers.phone, phone) });
      if (existing) {
        await db
          .update(customers)
          .set({ lastSeenAt: defaults.lastSeenAt, updatedAt: Date.now() })
          .where(eq(customers.id, existing.id));
        const refreshed = await db.query.customers.findFirst({ where: eq(customers.id, existing.id) });
        return { customer: refreshed!, isNew: false };
      }
      await db.insert(customers).values({ id: newId, phone, ...defaults });
      const created = await db.query.customers.findFirst({ where: eq(customers.id, newId) });
      return { customer: created!, isNew: true };
    },
    async listLeadsForCustomer(customerId: string) {
      return db.select().from(leads).where(eq(leads.customerId, customerId));
    },
    async incrementLeadCount(customerId: string): Promise<void> {
      const row = await db.query.customers.findFirst({ where: eq(customers.id, customerId) });
      if (!row) return;
      await db
        .update(customers)
        .set({ totalLeads: row.totalLeads + 1, updatedAt: Date.now() })
        .where(eq(customers.id, customerId));
    },
    async markPurchased(customerId: string): Promise<void> {
      await db
        .update(customers)
        .set({ hasPurchased: true, updatedAt: Date.now() })
        .where(eq(customers.id, customerId));
    },
    async updateCustomer(id: string, patch: Partial<CustomerInsert>): Promise<void> {
      await db.update(customers).set({ ...patch, updatedAt: Date.now() }).where(eq(customers.id, id));
    },
  };
}

export type CustomersRepo = ReturnType<typeof createCustomersRepo>;
