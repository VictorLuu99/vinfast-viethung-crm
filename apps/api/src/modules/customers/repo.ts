import { eq, and, or, like, isNull, lte, desc, inArray } from 'drizzle-orm';
import {
  customers,
  customerDocuments,
  customerMaintenance,
  leads,
  orders,
  users,
  type CustomerRow,
  type CustomerInsert,
  type CustomerDocumentRow,
  type CustomerDocumentInsert,
  type CustomerMaintenanceRow,
  type CustomerMaintenanceInsert,
} from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { sql } from 'drizzle-orm'; // used in selectDueMaintenance

export interface DueMaintenanceRow {
  id: string;
  customerId: string;
  scheduledAt: number;
  km: number | null;
  notes: string | null;
  assignedSaleId: string | null;
  branchId: string | null;
  customerFullName: string | null;
  customerPhone: string;
}

export function createCustomersRepo(db: AppDb) {
  return {
    // -------------------------------------------------------------------------
    // Existing methods
    // -------------------------------------------------------------------------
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

    // -------------------------------------------------------------------------
    // C2: List with filters
    // -------------------------------------------------------------------------
    async listCustomers(opts: {
      q?: string;
      segment?: string;
      hasPurchased?: boolean;
      branchId?: string;   // admin scope
      saleId?: string;     // sale scope
    }): Promise<CustomerRow[]> {
      // For sale/admin scope we need to join leads
      const needsLeadJoin = !!(opts.saleId || opts.branchId || opts.hasPurchased);

      if (needsLeadJoin) {
        // Build conditions for the join query
        const conditions: any[] = [];

        if (opts.q) {
          const pattern = `%${opts.q}%`;
          conditions.push(
            or(like(customers.fullName, pattern), like(customers.phone, pattern), like(customers.email, pattern)),
          );
        }
        if (opts.segment) conditions.push(eq(customers.segment, opts.segment));
        if (opts.hasPurchased !== undefined) conditions.push(eq(customers.hasPurchased, opts.hasPurchased));

        // Sub-query: get customer IDs matching lead scope
        let scopeConditions: any[] = [];
        if (opts.saleId) scopeConditions.push(eq(leads.assignedSaleId, opts.saleId));
        if (opts.branchId) scopeConditions.push(eq(leads.branchId, opts.branchId));

        // Get scoped customer IDs first
        const scopedLeads = await db
          .selectDistinct({ customerId: leads.customerId })
          .from(leads)
          .where(scopeConditions.length ? and(...scopeConditions) : undefined);

        if (!scopedLeads.length) return [];

        const customerIds = scopedLeads.map((r) => r.customerId);

        // Add customer ID filter using inArray
        conditions.push(inArray(customers.id, customerIds));

        return db.query.customers.findMany({
          where: conditions.length ? and(...conditions) : undefined,
          orderBy: [desc(customers.lastSeenAt)],
          limit: 500,
        });
      } else {
        // No lead join needed
        const conditions: any[] = [];
        if (opts.q) {
          const pattern = `%${opts.q}%`;
          conditions.push(
            or(like(customers.fullName, pattern), like(customers.phone, pattern), like(customers.email, pattern)),
          );
        }
        if (opts.segment) conditions.push(eq(customers.segment, opts.segment));
        if (opts.hasPurchased !== undefined) conditions.push(eq(customers.hasPurchased, opts.hasPurchased));

        return db.query.customers.findMany({
          where: conditions.length ? and(...conditions) : undefined,
          orderBy: [desc(customers.lastSeenAt)],
          limit: 500,
        });
      }
    },

    // -------------------------------------------------------------------------
    // C2: List all orders for customer
    // -------------------------------------------------------------------------
    async listOrdersForCustomer(customerId: string) {
      return db.select().from(orders).where(eq(orders.customerId, customerId));
    },

    // -------------------------------------------------------------------------
    // C2: Document CRUD
    // -------------------------------------------------------------------------
    async listDocuments(customerId: string): Promise<CustomerDocumentRow[]> {
      return db.query.customerDocuments.findMany({
        where: eq(customerDocuments.customerId, customerId),
        orderBy: [desc(customerDocuments.createdAt)],
      });
    },

    async createDocument(row: CustomerDocumentInsert): Promise<CustomerDocumentRow> {
      await db.insert(customerDocuments).values(row);
      const created = await db.query.customerDocuments.findFirst({
        where: eq(customerDocuments.id, row.id),
      });
      if (!created) throw new Error('Document insert failed');
      return created;
    },

    async getDocumentById(id: string): Promise<CustomerDocumentRow | undefined> {
      return db.query.customerDocuments.findFirst({ where: eq(customerDocuments.id, id) });
    },

    async deleteDocument(id: string): Promise<void> {
      await db.delete(customerDocuments).where(eq(customerDocuments.id, id));
    },

    // -------------------------------------------------------------------------
    // C2: Maintenance CRUD
    // -------------------------------------------------------------------------
    async listMaintenance(customerId: string): Promise<CustomerMaintenanceRow[]> {
      return db.query.customerMaintenance.findMany({
        where: eq(customerMaintenance.customerId, customerId),
        orderBy: [desc(customerMaintenance.scheduledAt)],
      });
    },

    async createMaintenance(row: CustomerMaintenanceInsert): Promise<CustomerMaintenanceRow> {
      await db.insert(customerMaintenance).values(row);
      const created = await db.query.customerMaintenance.findFirst({
        where: eq(customerMaintenance.id, row.id),
      });
      if (!created) throw new Error('Maintenance insert failed');
      return created;
    },

    async getMaintenanceById(id: string): Promise<CustomerMaintenanceRow | undefined> {
      return db.query.customerMaintenance.findFirst({ where: eq(customerMaintenance.id, id) });
    },

    async updateMaintenance(id: string, patch: Partial<CustomerMaintenanceInsert>): Promise<void> {
      await db.update(customerMaintenance).set(patch).where(eq(customerMaintenance.id, id));
    },

    async deleteMaintenance(id: string): Promise<void> {
      await db.delete(customerMaintenance).where(eq(customerMaintenance.id, id));
    },

    // -------------------------------------------------------------------------
    // C2: Cron helpers
    // -------------------------------------------------------------------------
    /**
     * Select maintenance entries due within 1 day that are not completed
     * and haven't had a task generated yet.
     */
    async selectDueMaintenance(now: number): Promise<DueMaintenanceRow[]> {
      const threshold = now - 86_400_000; // scheduledAt - 86400000 <= now  →  scheduledAt <= now + 86400000
      // Condition: completed_at IS NULL AND task_generated_at IS NULL AND scheduled_at - 86400000 <= now
      // i.e. scheduled_at <= now + 86400000
      const rows = await db
        .select({
          id: customerMaintenance.id,
          customerId: customerMaintenance.customerId,
          scheduledAt: customerMaintenance.scheduledAt,
          km: customerMaintenance.km,
          notes: customerMaintenance.notes,
          assignedSaleId: leads.assignedSaleId,
          branchId: leads.branchId,
          customerFullName: customers.fullName,
          customerPhone: customers.phone,
        })
        .from(customerMaintenance)
        .innerJoin(customers, eq(customers.id, customerMaintenance.customerId))
        .innerJoin(leads, eq(leads.customerId, customers.id))
        .where(
          and(
            isNull(customerMaintenance.completedAt),
            isNull(customerMaintenance.taskGeneratedAt),
            lte(customerMaintenance.scheduledAt, now + 86_400_000),
            sql`${customerMaintenance.scheduledAt} > ${threshold}`,
          ),
        )
        .orderBy(customerMaintenance.scheduledAt)
        .limit(100);

      // Deduplicate by maintenance id — pick first lead per customer
      const seen = new Set<string>();
      const result: DueMaintenanceRow[] = [];
      for (const row of rows) {
        if (seen.has(row.id)) continue;
        if (!row.assignedSaleId) continue; // skip if no assignedSale
        seen.add(row.id);
        result.push({
          id: row.id,
          customerId: row.customerId,
          scheduledAt: row.scheduledAt,
          km: row.km,
          notes: row.notes,
          assignedSaleId: row.assignedSaleId,
          branchId: row.branchId,
          customerFullName: row.customerFullName,
          customerPhone: row.customerPhone,
        });
      }
      return result;
    },

    async markMaintenanceTaskGenerated(id: string, now: number): Promise<void> {
      await db
        .update(customerMaintenance)
        .set({ taskGeneratedAt: now })
        .where(eq(customerMaintenance.id, id));
    },

    /** Find the first super_admin user (for cron system user). */
    async findFirstSuperAdmin(): Promise<{ id: string } | undefined> {
      const row = await db.query.users.findFirst({
        where: eq(users.role, 'super_admin'),
        columns: { id: true },
      });
      return row;
    },
  };
}

export type CustomersRepo = ReturnType<typeof createCustomersRepo>;
