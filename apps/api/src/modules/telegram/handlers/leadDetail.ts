import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { formatLeadDetail, type FullLeadInfo } from '@crm/telegram/templates';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import { getLeadDetailService } from '../../leads/service.js';
import { leadDetailKeyboard } from '../keyboards.js';
import { vehicleModels, leadSources } from '@crm/db';
import { eq, inArray } from 'drizzle-orm';

export async function handleLeadDetail(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
): Promise<void> {
  const db = createDb(env.DB);
  const botToken = env.TELEGRAM_BOT_TOKEN;

  try {
    const deps = {
      db,
      leadsRepo: createLeadsRepo(db),
      customersRepo: createCustomersRepo(db),
      usersRepo: createUsersRepo(db),
      appUrl: env.APP_URL,
    };
    const detail = await getLeadDetailService(deps, user, leadId);

    // Resolve vehicleModelIds → names
    let vehicleNames: string[] = [];
    if (detail.vehicleModelIds.length > 0) {
      const models = await db
        .select({ id: vehicleModels.id, name: vehicleModels.name })
        .from(vehicleModels)
        .where(inArray(vehicleModels.id, detail.vehicleModelIds));
      vehicleNames = models.map((m) => m.name);
    }

    // Resolve sourceId → source name
    let sourceName: string | null = null;
    if (detail.lead.sourceId) {
      const src = await db
        .select({ name: leadSources.name })
        .from(leadSources)
        .where(eq(leadSources.id, detail.lead.sourceId))
        .limit(1);
      sourceName = src[0]?.name ?? null;
    }

    const info: FullLeadInfo = {
      customerName: detail.customer?.fullName ?? 'Chưa có tên',
      customerPhone: detail.customer?.phone ?? '',
      customerArea: detail.customer?.area ?? null,
      sourceName,
      priority: detail.lead.priority,
      vehicleNames,
      status: detail.lead.status,
      saleNote: detail.lead.saleNote,
      lastStatusAt: detail.lead.lastStatusAt,
    };

    const canAccept =
      detail.lead.status === 'uncontacted' && detail.lead.assignedSaleId === user.id;
    const kb = leadDetailKeyboard(leadId, detail.lead.status, canAccept);
    await sendTelegramMessage(chatId, formatLeadDetail(info), botToken, { replyMarkup: kb });
  } catch (e: any) {
    const code = e?.code ?? '';
    let msg = 'Có lỗi xảy ra. Thử lại hoặc báo admin.';
    if (code === 'not_found') msg = 'Lead này không còn tồn tại hoặc bạn không có quyền xem.';
    else if (code === 'forbidden') msg = 'Bạn không có quyền xem lead này.';
    await sendTelegramMessage(chatId, msg, botToken);
    if (!code) console.error('[leadDetail]', e);
  }
}
