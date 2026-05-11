import { eq, and } from 'drizzle-orm';
import { pushSubscriptions } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { newId } from '@crm/shared/utils/ulid';

export interface UpsertInput {
  userId: string;
  endpoint: string;
  p256dhKey: string;
  authKey: string;
  userAgent: string | null;
}

export function createPushRepo(db: AppDb) {
  return {
    /** Upsert by endpoint. Returns the row id. Last writer wins on user_id (shared device). */
    async upsert(input: UpsertInput): Promise<string> {
      const now = Date.now();
      const existing = await db.query.pushSubscriptions.findFirst({
        where: eq(pushSubscriptions.endpoint, input.endpoint),
      });
      if (existing) {
        await db
          .update(pushSubscriptions)
          .set({
            userId: input.userId,
            p256dhKey: input.p256dhKey,
            authKey: input.authKey,
            userAgent: input.userAgent,
            lastUsedAt: now,
          })
          .where(eq(pushSubscriptions.id, existing.id));
        return existing.id;
      }
      const id = newId();
      await db.insert(pushSubscriptions).values({
        id,
        userId: input.userId,
        endpoint: input.endpoint,
        p256dhKey: input.p256dhKey,
        authKey: input.authKey,
        userAgent: input.userAgent,
        createdAt: now,
        lastUsedAt: now,
      });
      return id;
    },

    async listByUser(userId: string) {
      return db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    },

    async deleteByIdForUser(id: string, userId: string): Promise<boolean> {
      const existing = await db.query.pushSubscriptions.findFirst({
        where: and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, userId)),
      });
      if (!existing) return false;
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.id, id));
      return true;
    },

    async deleteByEndpoint(endpoint: string): Promise<void> {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
    },

    async touchLastUsed(id: string): Promise<void> {
      await db
        .update(pushSubscriptions)
        .set({ lastUsedAt: Date.now() })
        .where(eq(pushSubscriptions.id, id));
    },
  };
}

export type PushRepo = ReturnType<typeof createPushRepo>;
