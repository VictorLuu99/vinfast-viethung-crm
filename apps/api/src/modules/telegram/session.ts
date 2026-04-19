import { eq, lt } from 'drizzle-orm';
import { telegramSessions } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export const SESSION_TTL_MS = 30 * 60 * 1000;

export interface Session<T = Record<string, unknown>> {
  chatId: string;
  userId: string;
  stateKey: string;
  stateData: T;
  expiresAt: number;
}

export function createSessionRepo(db: AppDb) {
  return {
    async get<T = Record<string, unknown>>(chatId: string): Promise<Session<T> | null> {
      const row = await db.query.telegramSessions.findFirst({
        where: eq(telegramSessions.chatId, chatId),
      });
      if (!row) return null;
      if (row.expiresAt < Date.now()) {
        // Lazy cleanup
        await db.delete(telegramSessions).where(eq(telegramSessions.chatId, chatId));
        return null;
      }
      return {
        chatId: row.chatId,
        userId: row.userId,
        stateKey: row.stateKey,
        stateData: JSON.parse(row.stateData) as T,
        expiresAt: row.expiresAt,
      };
    },

    async upsert<T = Record<string, unknown>>(
      chatId: string,
      userId: string,
      stateKey: string,
      stateData: T,
    ): Promise<void> {
      const now = Date.now();
      const expiresAt = now + SESSION_TTL_MS;
      const json = JSON.stringify(stateData);
      await db
        .insert(telegramSessions)
        .values({
          chatId,
          userId,
          stateKey,
          stateData: json,
          expiresAt,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: telegramSessions.chatId,
          set: { userId, stateKey, stateData: json, expiresAt, updatedAt: now },
        });
    },

    async clear(chatId: string): Promise<void> {
      await db.delete(telegramSessions).where(eq(telegramSessions.chatId, chatId));
    },

    async cleanupExpired(): Promise<number> {
      const now = Date.now();
      const res = await db
        .delete(telegramSessions)
        .where(lt(telegramSessions.expiresAt, now))
        .returning({ id: telegramSessions.chatId });
      return res.length;
    },

    // test-only helper to force expiry
    async touchExpiry(chatId: string, expiresAt: number): Promise<void> {
      await db
        .update(telegramSessions)
        .set({ expiresAt })
        .where(eq(telegramSessions.chatId, chatId));
    },
  };
}

export type SessionRepo = ReturnType<typeof createSessionRepo>;
