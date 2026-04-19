import { and, eq, lt, lte, sql } from 'drizzle-orm';
import { notificationLog } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { newId } from '@crm/shared/utils/ulid';
import type { TelegramInlineKeyboard } from '@crm/telegram/client';

export interface InsertNotification {
  type: string;
  targetChatId: string;
  targetUserId?: string | null;
  relatedLeadId?: string | null;
  payload: string;
  /** Telegram Forum topic thread ID. Null/undefined = General topic or DM. */
  targetThreadId?: number | null;
  scheduledAt?: number;
  /** Optional Telegram inline keyboard. Will be JSON-serialised into the row. */
  replyMarkup?: TelegramInlineKeyboard;
}

export function createNotificationsRepo(db: AppDb) {
  return {
    async insert(noti: InsertNotification): Promise<string> {
      const id = newId();
      const now = Date.now();
      await db.insert(notificationLog).values({
        id,
        type: noti.type,
        targetChatId: noti.targetChatId,
        targetUserId: noti.targetUserId ?? null,
        relatedLeadId: noti.relatedLeadId ?? null,
        payload: noti.payload,
        replyMarkup: noti.replyMarkup ? JSON.stringify(noti.replyMarkup) : null,
        targetThreadId: noti.targetThreadId ?? null,
        status: 'pending',
        attempts: 0,
        lastError: null,
        scheduledAt: noti.scheduledAt ?? now,
        sentAt: null,
        createdAt: now,
      });
      return id;
    },

    async getPending(limit = 50) {
      const now = Date.now();
      return db
        .select()
        .from(notificationLog)
        .where(
          and(
            eq(notificationLog.status, 'pending'),
            lt(notificationLog.attempts, 3),
            lte(notificationLog.scheduledAt, now),
          ),
        )
        .limit(limit);
    },

    async markSent(id: string): Promise<void> {
      await db
        .update(notificationLog)
        .set({
          status: 'sent',
          sentAt: Date.now(),
          attempts: sql`${notificationLog.attempts} + 1`,
        })
        .where(eq(notificationLog.id, id));
    },

    async markFailed(id: string, error: string): Promise<void> {
      const row = await db.query.notificationLog.findFirst({
        where: eq(notificationLog.id, id),
      });
      const newAttempts = (row?.attempts ?? 0) + 1;
      const newStatus = newAttempts >= 3 ? 'failed' : 'pending';
      await db
        .update(notificationLog)
        .set({ status: newStatus, attempts: newAttempts, lastError: error })
        .where(eq(notificationLog.id, id));
    },

    async existsRecent(type: string, relatedLeadId: string, windowMs: number): Promise<boolean> {
      const cutoff = Date.now() - windowMs;
      const row = await db.query.notificationLog.findFirst({
        where: and(
          eq(notificationLog.type, type),
          eq(notificationLog.relatedLeadId, relatedLeadId),
          sql`${notificationLog.createdAt} > ${cutoff}`,
        ),
      });
      return !!row;
    },
  };
}

export type NotificationsRepo = ReturnType<typeof createNotificationsRepo>;
