import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import {
  acceptLeadService,
  changeStatusService,
  changePriorityService,
} from '../../leads/service.js';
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

async function safeCall(
  chatId: string,
  env: CloudflareBindings,
  fn: () => Promise<void>,
): Promise<void> {
  try {
    await fn();
  } catch (e: any) {
    const code = e?.code ?? '';
    let msg = 'Có lỗi xảy ra. Thử lại hoặc báo admin.';
    if (code === 'not_found') {
      msg = 'Lead này không còn tồn tại hoặc bạn không có quyền xem.';
    } else if (code === 'forbidden') {
      msg = 'Bạn không có quyền thực hiện thao tác này.';
    } else if (code === 'bad_request' || code === 'conflict') {
      // Surface the service's message when it's user-facing
      msg = e.message ?? msg;
    }
    await sendTelegramMessage(chatId, msg, env.TELEGRAM_BOT_TOKEN);
    if (!code) console.error('[bot leadActions]', e);
  }
}

export async function handleAccept(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
): Promise<void> {
  await safeCall(chatId, env, async () => {
    await acceptLeadService(buildDeps(env), user, leadId);
    await sendTelegramMessage(chatId, '✅ Đã tiếp nhận.', env.TELEGRAM_BOT_TOKEN);
    await handleLeadDetail(chatId, user, env, leadId);
  });
}

export async function handleChangeStatus(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
  status: string,
): Promise<void> {
  await safeCall(chatId, env, async () => {
    await changeStatusService(buildDeps(env), user, leadId, status, null);
    await sendTelegramMessage(chatId, '✅ Đã đổi trạng thái.', env.TELEGRAM_BOT_TOKEN);
    await handleLeadDetail(chatId, user, env, leadId);
  });
}

export async function handleChangePriority(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
  priority: 'hot' | 'warm' | 'cold',
): Promise<void> {
  await safeCall(chatId, env, async () => {
    await changePriorityService(buildDeps(env), user, leadId, priority);
    await sendTelegramMessage(chatId, '✅ Đã đổi ưu tiên.', env.TELEGRAM_BOT_TOKEN);
    await handleLeadDetail(chatId, user, env, leadId);
  });
}
