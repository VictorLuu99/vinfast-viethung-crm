import { eq } from 'drizzle-orm';
import { users } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { createPushRepo } from './repo.js';
import type { Sender } from './sender.js';
import type { PushPayload } from './types.js';

export interface PushServiceDeps {
  db: AppDb;
  sender: Pick<Sender, 'send'>;
}

export function createPushService(deps: PushServiceDeps) {
  const repo = createPushRepo(deps.db);
  return {
    /**
     * Best-effort fan-out. Never throws. Caller should wrap in ctx.waitUntil().
     * Skips users with push_enabled=false or active=false.
     */
    async notifyUser(userId: string, payload: PushPayload): Promise<void> {
      try {
        const user = await deps.db.query.users.findFirst({ where: eq(users.id, userId) });
        if (!user || !user.pushEnabled || !user.active) return;

        const subs = await repo.listByUser(userId);
        if (subs.length === 0) return;

        await Promise.all(
          subs.map(async (sub) => {
            try {
              const result = await deps.sender.send(
                { endpoint: sub.endpoint, p256dhKey: sub.p256dhKey, authKey: sub.authKey },
                payload,
              );
              if (result.status === 'gone') {
                await repo.deleteByEndpoint(sub.endpoint);
              } else if (result.status === 'ok') {
                await repo.touchLastUsed(sub.id);
              } else {
                console.error('push send error', {
                  userId,
                  endpoint: sub.endpoint,
                  httpStatus: result.httpStatus,
                  body: result.body,
                });
              }
            } catch (err) {
              console.error('push send exception', { userId, endpoint: sub.endpoint, err });
            }
          }),
        );
      } catch (err) {
        console.error('pushService.notifyUser failed', { userId, err });
      }
    },
  };
}

export type PushService = ReturnType<typeof createPushService>;
