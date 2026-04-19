import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import { changeStatusService } from '../../leads/service.js';
import { createSessionRepo } from '../session.js';
import { encodeCallback } from '../router.js';
import { handleLeadDetail } from './leadDetail.js';

function buildDeps(env: CloudflareBindings) {
  const db = createDb(env.DB);
  return {
    db,
    leadsRepo: createLeadsRepo(db),
    customersRepo: createCustomersRepo(db),
    usersRepo: createUsersRepo(db),
    appUrl: env.APP_URL,
  };
}

/** Step 1 → show confirm keyboard */
export async function handleLostStart(
  chatId: string,
  _user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '⚠ Bạn chắc chắn muốn đánh dấu lead này là <b>Đã mất</b>?',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '✅ Xác nhận mất', callback_data: encodeCallback('ll.confirm', [leadId]) },
            { text: '↩ Hủy', callback_data: encodeCallback('ll.cancel') },
          ],
        ],
      },
    },
  );
}

/** Step 2 → start reason session */
export async function handleLostConfirm(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  await sessionRepo.upsert(chatId, user.id, `lost_reason:${leadId}`, {});
  await sendTelegramMessage(
    chatId,
    '✏ Nhập lý do mất (tùy chọn), hoặc bấm Bỏ qua:',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [
          [{ text: '⏭ Bỏ qua', callback_data: encodeCallback('lr.skip') }],
        ],
      },
    },
  );
}

/** User cancels from confirm step */
export async function handleLostCancel(
  chatId: string,
  _user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  await sendTelegramMessage(chatId, '↩ Đã hủy.', env.TELEGRAM_BOT_TOKEN);
}

/** Called when user bấm Bỏ qua */
export async function handleLostSkip(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const session = await sessionRepo.get(chatId);
  if (!session || !session.stateKey.startsWith('lost_reason:')) {
    await sendTelegramMessage(
      chatId,
      'Phiên đã hết hạn. Bấm /menu để thao tác.',
      env.TELEGRAM_BOT_TOKEN,
    );
    return;
  }
  const leadId = session.stateKey.slice('lost_reason:'.length);
  await completeLost(chatId, user, env, leadId, null);
}

/** Called from webhook routeText when session is lost_reason:* */
export async function handleLostReasonText(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
  text: string,
): Promise<void> {
  await completeLost(chatId, user, env, leadId, text);
}

async function completeLost(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
  reason: string | null,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  try {
    await changeStatusService(buildDeps(env), user, leadId, 'lost', reason);
    await sessionRepo.clear(chatId);
    await sendTelegramMessage(chatId, '✅ Đã đánh dấu Đã mất.', env.TELEGRAM_BOT_TOKEN);
    await handleLeadDetail(chatId, user, env, leadId);
  } catch (e: any) {
    const code = e?.code ?? '';
    let msg = 'Có lỗi xảy ra. Thử lại hoặc báo admin.';
    if (code === 'not_found') msg = 'Lead này không còn tồn tại.';
    else if (code === 'forbidden') msg = 'Bạn không có quyền.';
    else if (code === 'bad_request' || code === 'conflict') msg = e.message ?? msg;
    await sendTelegramMessage(chatId, msg, env.TELEGRAM_BOT_TOKEN);
    if (!code) console.error('[leadLost]', e);
  }
}
