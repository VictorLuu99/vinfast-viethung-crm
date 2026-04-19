import { sendTelegramMessage, type TelegramInlineKeyboard } from '@crm/telegram/client';
import type { NotificationsRepo } from './repo.js';

export interface DispatchDeps {
  repo: NotificationsRepo;
  botToken: string;
}

export async function dispatchPendingNotifications(deps: DispatchDeps): Promise<{
  sent: number;
  failed: number;
}> {
  const pending = await deps.repo.getPending(50);
  let sent = 0;
  let failed = 0;

  for (const noti of pending) {
    let replyMarkup: TelegramInlineKeyboard | undefined;
    if (noti.replyMarkup) {
      try {
        replyMarkup = JSON.parse(noti.replyMarkup) as TelegramInlineKeyboard;
      } catch {
        // Malformed stored keyboard — drop it rather than fail the whole message.
        replyMarkup = undefined;
      }
    }
    const result = await sendTelegramMessage(noti.targetChatId, noti.payload, deps.botToken, {
      messageThreadId: noti.targetThreadId,
      replyMarkup,
    });
    if (result.ok) {
      await deps.repo.markSent(noti.id);
      sent++;
    } else {
      await deps.repo.markFailed(noti.id, result.error ?? 'Unknown');
      failed++;
    }
  }

  return { sent, failed };
}
