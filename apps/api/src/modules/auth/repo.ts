import { eq } from 'drizzle-orm';
import { users, type UserRow } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createAuthRepo(db: AppDb) {
  return {
    async findByUsername(username: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.username, username) });
    },
    async findById(id: string): Promise<UserRow | undefined> {
      return db.query.users.findFirst({ where: eq(users.id, id) });
    },
    async updatePassword(id: string, passwordHash: string): Promise<void> {
      await db
        .update(users)
        .set({ passwordHash, mustChangePassword: false, updatedAt: Date.now() })
        .where(eq(users.id, id));
    },
  };
}

export type AuthRepo = ReturnType<typeof createAuthRepo>;
