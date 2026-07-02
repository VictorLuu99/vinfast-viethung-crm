import { and, eq, or, like, gte, lte, desc, asc, inArray, sql, type SQL } from 'drizzle-orm';
import {
  leads,
  customers,
  leadActivities,
  leadVehicleInterests,
  leadPurchases,
  users,
  type LeadRow,
  type LeadInsert,
} from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export interface ListLeadsFilters {
  status?: string;
  priority?: string;
  branchId?: string;
  saleId?: string;
  unassigned?: boolean;
  sourceId?: string;
  mktId?: string;
  shift?: string;
  q?: string;
  dateFrom?: number;
  dateTo?: number;
  sort: 'newest' | 'oldest' | 'stale';
  page: number;
  pageSize: number;
  /** Set by repo caller per role: sale → only own leads */
  forceSaleId?: string;
}

export function createLeadsRepo(db: AppDb) {
  return {
    async getById(id: string): Promise<LeadRow | undefined> {
      return db.query.leads.findFirst({ where: eq(leads.id, id) });
    },

    async getLeadDetail(id: string) {
      const lead = await db.query.leads.findFirst({ where: eq(leads.id, id) });
      if (!lead) return undefined;
      const customer = await db.query.customers.findFirst({
        where: eq(customers.id, lead.customerId),
      });
      const interestRows = await db
        .select({ vehicleModelId: leadVehicleInterests.vehicleModelId })
        .from(leadVehicleInterests)
        .where(eq(leadVehicleInterests.leadId, id));
      const purchase = await db.query.leadPurchases.findFirst({
        where: eq(leadPurchases.leadId, id),
      });
      return {
        lead,
        customer,
        vehicleModelIds: interestRows.map((r) => r.vehicleModelId),
        purchase,
      };
    },

    async listActivities(leadId: string) {
      return db
        .select({
          id: leadActivities.id,
          userId: leadActivities.userId,
          userDisplayName: users.displayName,
          type: leadActivities.type,
          fromValue: leadActivities.fromValue,
          toValue: leadActivities.toValue,
          content: leadActivities.content,
          createdAt: leadActivities.createdAt,
        })
        .from(leadActivities)
        .leftJoin(users, eq(leadActivities.userId, users.id))
        .where(eq(leadActivities.leadId, leadId))
        .orderBy(desc(leadActivities.createdAt));
    },

    async list(filters: ListLeadsFilters) {
      const clauses: SQL[] = [];
      if (filters.status) clauses.push(eq(leads.status, filters.status));
      if (filters.priority) clauses.push(eq(leads.priority, filters.priority));
      if (filters.branchId) clauses.push(eq(leads.branchId, filters.branchId));
      if (filters.sourceId) clauses.push(eq(leads.sourceId, filters.sourceId));
      if (filters.mktId) clauses.push(eq(leads.assignedMktId, filters.mktId));
      if (filters.shift) clauses.push(eq(leads.shift, filters.shift));
      if (filters.dateFrom) clauses.push(gte(leads.receivedAt, filters.dateFrom));
      if (filters.dateTo) clauses.push(lte(leads.receivedAt, filters.dateTo));
      if (filters.forceSaleId) {
        clauses.push(eq(leads.assignedSaleId, filters.forceSaleId));
      } else if (filters.unassigned) {
        clauses.push(sql`${leads.assignedSaleId} IS NULL`);
      } else if (filters.saleId) {
        clauses.push(eq(leads.assignedSaleId, filters.saleId));
      }
      if (filters.q) {
        const term = `%${filters.q}%`;
        const orClause = or(like(customers.phone, term), like(customers.fullName, term));
        if (orClause) clauses.push(orClause);
      }

      const orderCol =
        filters.sort === 'oldest'
          ? asc(leads.receivedAt)
          : filters.sort === 'stale'
            ? asc(leads.lastStatusAt)
            : desc(leads.receivedAt);

      const offset = (filters.page - 1) * filters.pageSize;

      const rows = await db
        .select({ lead: leads, customer: customers })
        .from(leads)
        .innerJoin(customers, eq(leads.customerId, customers.id))
        .where(clauses.length ? and(...clauses) : undefined)
        // Secondary key keeps OFFSET pagination stable when many leads share the same
        // receivedAt (bulk imports) — without it pages can repeat/skip rows.
        .orderBy(orderCol, desc(leads.id))
        .limit(filters.pageSize)
        .offset(offset);

      const countResult = await db
        .select({ c: sql<number>`COUNT(*)` })
        .from(leads)
        .innerJoin(customers, eq(leads.customerId, customers.id))
        .where(clauses.length ? and(...clauses) : undefined);
      const total = Number(countResult[0]?.c ?? 0);

      return { rows, total };
    },

    async listByStatusesForSale(params: {
      saleId: string;
      statuses: string[];
      page: number;
      pageSize: number;
    }): Promise<{
      rows: Array<{ lead: LeadRow; customer: typeof customers.$inferSelect }>;
      total: number;
    }> {
      const whereClause =
        params.statuses.length > 0
          ? and(eq(leads.assignedSaleId, params.saleId), inArray(leads.status, params.statuses))
          : eq(leads.assignedSaleId, params.saleId);

      const offset = (params.page - 1) * params.pageSize;

      const priorityOrder = sql`CASE ${leads.priority} WHEN 'hot' THEN 0 WHEN 'warm' THEN 1 ELSE 2 END`;

      const rows = await db
        .select({ lead: leads, customer: customers })
        .from(leads)
        .innerJoin(customers, eq(leads.customerId, customers.id))
        .where(whereClause)
        .orderBy(priorityOrder, desc(leads.lastStatusAt))
        .limit(params.pageSize)
        .offset(offset);

      const countResult = await db
        .select({ c: sql<number>`COUNT(*)` })
        .from(leads)
        .innerJoin(customers, eq(leads.customerId, customers.id))
        .where(whereClause);
      const total = Number(countResult[0]?.c ?? 0);

      return { rows, total };
    },

    async insertLead(row: LeadInsert): Promise<LeadRow> {
      await db.insert(leads).values(row);
      const created = await db.query.leads.findFirst({ where: eq(leads.id, row.id) });
      if (!created) throw new Error('Lead insert failed');
      return created;
    },

    async insertVehicleInterests(leadId: string, vehicleModelIds: string[]): Promise<void> {
      if (vehicleModelIds.length === 0) return;
      await db
        .insert(leadVehicleInterests)
        .values(vehicleModelIds.map((id) => ({ leadId, vehicleModelId: id })));
    },

    async replaceVehicleInterests(leadId: string, vehicleModelIds: string[]): Promise<void> {
      await db.delete(leadVehicleInterests).where(eq(leadVehicleInterests.leadId, leadId));
      await this.insertVehicleInterests(leadId, vehicleModelIds);
    },

    async updateLead(id: string, patch: Partial<LeadInsert>): Promise<void> {
      await db
        .update(leads)
        .set({ ...patch, updatedAt: Date.now() })
        .where(eq(leads.id, id));
    },

    async insertActivity(row: {
      id: string;
      leadId: string;
      userId: string;
      type: string;
      fromValue?: string | null;
      toValue?: string | null;
      content?: string | null;
    }): Promise<void> {
      await db.insert(leadActivities).values({
        id: row.id,
        leadId: row.leadId,
        userId: row.userId,
        type: row.type,
        fromValue: row.fromValue ?? null,
        toValue: row.toValue ?? null,
        content: row.content ?? null,
        createdAt: Date.now(),
      });
    },

    async insertPurchase(row: {
      leadId: string;
      vehicleModelId: string;
      color: string | null;
      salePrice: number;
      paymentMethod: string;
      invoiceNumber: string | null;
      purchasedAt: number;
      createdBy: string;
    }): Promise<void> {
      await db.insert(leadPurchases).values({
        leadId: row.leadId,
        vehicleModelId: row.vehicleModelId,
        color: row.color,
        salePrice: row.salePrice,
        paymentMethod: row.paymentMethod,
        invoiceNumber: row.invoiceNumber,
        purchasedAt: row.purchasedAt,
        createdBy: row.createdBy,
        createdAt: Date.now(),
      });
    },
  };
}

export type LeadsRepo = ReturnType<typeof createLeadsRepo>;
