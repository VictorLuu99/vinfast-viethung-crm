import { eq } from 'drizzle-orm';
import { branches, type BranchRow, type BranchInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createBranchesRepo(db: AppDb) {
  return {
    async list(): Promise<BranchRow[]> {
      return db.select().from(branches);
    },
    async getById(id: string): Promise<BranchRow | undefined> {
      return db.query.branches.findFirst({ where: eq(branches.id, id) });
    },
    async create(row: BranchInsert): Promise<BranchRow> {
      await db.insert(branches).values(row);
      const created = await db.query.branches.findFirst({ where: eq(branches.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },
    async update(id: string, patch: Partial<BranchInsert>): Promise<void> {
      await db.update(branches).set({ ...patch, updatedAt: Date.now() }).where(eq(branches.id, id));
    },
  };
}
