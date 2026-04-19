import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb, type AppDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import { updateLeadInfoService } from '../../leads/service.js';
import { createSessionRepo, type Session } from '../session.js';
import { encodeCallback } from '../router.js';
import { handleLeadDetail } from './leadDetail.js';
import { vehicleModels, leadVehicleInterests } from '@crm/db';
import { eq } from 'drizzle-orm';

export interface EditState {
  step: 1 | 2 | 3;
  leadId: string;
  inputs: {
    fullName?: string;
    area?: string | null;
    vehicleModelIds?: string[]; // current selection during step 3
  };
}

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

async function loadCurrentVehicleIds(db: AppDb, leadId: string): Promise<string[]> {
  const rows = await db
    .select({ id: leadVehicleInterests.vehicleModelId })
    .from(leadVehicleInterests)
    .where(eq(leadVehicleInterests.leadId, leadId));
  return rows.map((r) => r.id);
}

async function promptName(chatId: string, env: CloudflareBindings): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '✏ <b>Bước 1/3 — Tên khách</b>\n\nNhập tên mới, hoặc bấm Bỏ qua:',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '⏭ Bỏ qua', callback_data: encodeCallback('ei.skip.name') },
            { text: '↩ Hủy', callback_data: encodeCallback('ei.cancel') },
          ],
        ],
      },
    },
  );
}

async function promptArea(chatId: string, env: CloudflareBindings): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '📍 <b>Bước 2/3 — Khu vực</b>\n\nNhập khu vực mới, hoặc bấm Bỏ qua:',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '⏭ Bỏ qua', callback_data: encodeCallback('ei.skip.area') },
            { text: '↩ Hủy', callback_data: encodeCallback('ei.cancel') },
          ],
        ],
      },
    },
  );
}

async function promptVehicles(
  chatId: string,
  env: CloudflareBindings,
  selected: string[],
): Promise<void> {
  const db = createDb(env.DB);
  const models = await db
    .select({ id: vehicleModels.id, name: vehicleModels.name })
    .from(vehicleModels)
    .where(eq(vehicleModels.active, true));
  const rows: Array<Array<{ text: string; callback_data: string }>> = models.map((m) => [
    {
      text: (selected.includes(m.id) ? '✓ ' : '') + m.name,
      callback_data: encodeCallback('ei.veh', [m.id]),
    },
  ]);
  rows.push([
    { text: '✅ Xong', callback_data: encodeCallback('ei.done') },
    { text: '↩ Hủy', callback_data: encodeCallback('ei.cancel') },
  ]);
  await sendTelegramMessage(
    chatId,
    '🏍 <b>Bước 3/3 — Xe quan tâm</b>\n\nBấm để chọn/bỏ chọn (có thể chọn nhiều):',
    env.TELEGRAM_BOT_TOKEN,
    { replyMarkup: { inline_keyboard: rows } },
  );
}

/** Entry point — callback l.edit:<leadId> */
export async function handleEditStart(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const state: EditState = { step: 1, leadId, inputs: {} };
  await sessionRepo.upsert(chatId, user.id, `edit_info:${leadId}`, state);
  await promptName(chatId, env);
}

/** Callbacks ei.* */
export async function handleEditCallback(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  action: string,
  args: string[],
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);

  // Global cancel — works even without session
  if (action === 'ei.cancel') {
    await sessionRepo.clear(chatId);
    await sendTelegramMessage(chatId, '↩ Đã hủy.', env.TELEGRAM_BOT_TOKEN);
    return;
  }

  const session = await sessionRepo.get<EditState>(chatId);
  if (!session || !session.stateKey.startsWith('edit_info:')) {
    await sendTelegramMessage(
      chatId,
      'Phiên đã hết hạn. Bắt đầu lại từ /menu.',
      env.TELEGRAM_BOT_TOKEN,
    );
    return;
  }
  const state = session.stateData;

  if (action === 'ei.skip.name') {
    state.step = 2;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptArea(chatId, env);
    return;
  }

  if (action === 'ei.skip.area') {
    // Entering step 3 — initialize selected from current DB state
    const current = await loadCurrentVehicleIds(db, state.leadId);
    state.inputs.vehicleModelIds = current;
    state.step = 3;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptVehicles(chatId, env, current);
    return;
  }

  if (action === 'ei.veh') {
    const modelId = args[0];
    if (!modelId) return;
    const selected = state.inputs.vehicleModelIds ?? [];
    const idx = selected.indexOf(modelId);
    if (idx >= 0) selected.splice(idx, 1);
    else selected.push(modelId);
    state.inputs.vehicleModelIds = selected;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptVehicles(chatId, env, selected);
    return;
  }

  if (action === 'ei.done') {
    // Build patch — only include fields that actually changed
    const patch: {
      fullName?: string;
      area?: string | null;
      vehicleModelIds?: string[];
    } = {};
    if (state.inputs.fullName !== undefined) patch.fullName = state.inputs.fullName;
    if (state.inputs.area !== undefined) patch.area = state.inputs.area;
    if (state.inputs.vehicleModelIds !== undefined) {
      // Only include if different from current
      const current = await loadCurrentVehicleIds(db, state.leadId);
      const next = state.inputs.vehicleModelIds;
      const same =
        current.length === next.length && current.every((id) => next.includes(id));
      if (!same) patch.vehicleModelIds = next;
    }
    try {
      if (Object.keys(patch).length > 0) {
        await updateLeadInfoService(buildDeps(env), user, state.leadId, patch);
      }
      await sessionRepo.clear(chatId);
      await sendTelegramMessage(chatId, '✅ Đã cập nhật thông tin.', env.TELEGRAM_BOT_TOKEN);
      await handleLeadDetail(chatId, user, env, state.leadId);
    } catch (e: any) {
      const code = e?.code ?? '';
      let msg = 'Có lỗi xảy ra.';
      if (code === 'not_found') msg = 'Lead không tồn tại.';
      else if (code === 'forbidden') msg = 'Bạn không có quyền.';
      else if (code === 'bad_request' || code === 'conflict') msg = e.message ?? msg;
      await sendTelegramMessage(chatId, msg, env.TELEGRAM_BOT_TOKEN);
      if (!code) console.error('[editLead]', e);
    }
    return;
  }
}

/** Text input handler — called from routeText when stateKey starts with edit_info: */
export async function handleEditText(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  session: Session<EditState>,
  text: string,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const state = session.stateData;
  const trimmed = text.trim();

  if (state.step === 1) {
    state.inputs.fullName = trimmed;
    state.step = 2;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptArea(chatId, env);
    return;
  }
  if (state.step === 2) {
    state.inputs.area = trimmed.length > 0 ? trimmed : null;
    // Entering step 3 — load current vehicle ids as initial selection
    const current = await loadCurrentVehicleIds(db, state.leadId);
    state.inputs.vehicleModelIds = current;
    state.step = 3;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptVehicles(chatId, env, current);
    return;
  }
  // Step 3 doesn't accept text — guide user back to buttons
  await sendTelegramMessage(
    chatId,
    'Vui lòng dùng các nút bên trên, hoặc /cancel để hủy.',
    env.TELEGRAM_BOT_TOKEN,
  );
}
