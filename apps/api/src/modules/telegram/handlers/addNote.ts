import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import { addNoteService } from '../../leads/service.js';
import { createSessionRepo } from '../session.js';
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

/** Start the note capture session */
export async function handleAddNoteStart(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
): Promise<void> {
  const db = createDb(env.DB);
  await createSessionRepo(db).upsert(chatId, user.id, `add_note:${leadId}`, {});
  await sendTelegramMessage(
    chatId,
    '✏ Nhập nội dung ghi chú cho lead. Gõ /cancel để hủy.',
    env.TELEGRAM_BOT_TOKEN,
  );
}

/** Called from routeText when session is add_note:* */
export async function handleAddNoteText(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
  text: string,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  try {
    await addNoteService(buildDeps(env), user, leadId, text, 'sale');
    await sessionRepo.clear(chatId);
    await sendTelegramMessage(chatId, '✅ Đã thêm ghi chú.', env.TELEGRAM_BOT_TOKEN);
    await handleLeadDetail(chatId, user, env, leadId);
  } catch (e: any) {
    const code = e?.code ?? '';
    let msg = 'Có lỗi xảy ra. Thử lại hoặc báo admin.';
    if (code === 'not_found') msg = 'Lead này không còn tồn tại.';
    else if (code === 'forbidden') msg = 'Bạn không có quyền.';
    else if (code === 'bad_request' || code === 'conflict') msg = e.message ?? msg;
    await sendTelegramMessage(chatId, msg, env.TELEGRAM_BOT_TOKEN);
    if (!code) console.error('[addNote]', e);
  }
}
