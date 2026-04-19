import { and, eq, sql, inArray } from 'drizzle-orm';
import { users, leads, type UserRow, type UserInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createUsersRepo(db: AppDb) {
  return {
    async list(filters: { role?: string; branchId?: string; active?: boolean }) {
      const clauses = [];
      clauses.push(eq(users.isShow, true));
      if (filters.role) clauses.push(eq(users.role, filters.role));
      if (filters.branchId) clauses.push(eq(users.branchId, filters.branchId));
      if (filters.active !== undefined) clauses.push(eq(users.active, filters.active));
      const rows = await db
        .select()
        .from(users)
        .where(clauses.length ? and(...clauses) : undefined);
      return rows;
    },
    async getById(id: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.id, id) });
    },
    async getByUsername(username: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.username, username) });
    },
    async getByTelegramChatId(chatId: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.telegramChatId, chatId) });
    },
    async create(row: UserInsert): Promise<UserRow> {
      await db.insert(users).values(row);
      const created = await db.query.users.findFirst({ where: eq(users.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },
    async update(id: string, patch: Partial<UserInsert>): Promise<void> {
      await db.update(users).set({ ...patch, updatedAt: Date.now() }).where(eq(users.id, id));
    },
    async softDelete(id: string): Promise<void> {
      await db.update(users).set({ active: false, updatedAt: Date.now() }).where(eq(users.id, id));
    },
    async salesWithLoad(): Promise<
      Array<{ id: string; displayName: string; branchId: string | null; activeLeadCount: number }>
    > {
      // Count leads that are not terminal (purchased/lost) for each active sale
      const saleRows = await db
        .select({ id: users.id, displayName: users.displayName, branchId: users.branchId })
        .from(users)
        .where(and(eq(users.role, 'sale'), eq(users.active, true)));

      if (saleRows.length === 0) return [];

      const saleIds = saleRows.map((r) => r.id);
      const counts = await db
        .select({
          saleId: leads.assignedSaleId,
          count: sql<number>`COUNT(*)`.as('count'),
        })
        .from(leads)
        .where(
          and(
            inArray(leads.assignedSaleId, saleIds),
            sql`${leads.status} NOT IN ('purchased','lost')`,
          ),
        )
        .groupBy(leads.assignedSaleId);

      const countBySaleId = new Map(counts.map((c) => [c.saleId, Number(c.count)]));
      return saleRows.map((r) => ({
        id: r.id,
        displayName: r.displayName,
        branchId: r.branchId,
        activeLeadCount: countBySaleId.get(r.id) ?? 0,
      }));
    },
  };
}

export type UsersRepo = ReturnType<typeof createUsersRepo>;
