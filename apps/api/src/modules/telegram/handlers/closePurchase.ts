import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { formatVND } from '@crm/telegram/templates';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import { closePurchaseService } from '../../leads/service.js';
import { createSessionRepo, type Session } from '../session.js';
import { encodeCallback } from '../router.js';
import { confirmKeyboard, skipOrCancelKeyboard } from '../keyboards.js';
import { handleLeadDetail } from './leadDetail.js';
import { vehicleModels } from '@crm/db';
import { eq } from 'drizzle-orm';
import type { ClosePurchaseInput } from '@crm/shared/schemas';

export interface CloseState {
  step: 1 | 2 | 3 | 4 | 5 | 6;
  leadId: string;
  inputs: {
    vehicleModelId?: string;
    color?: string | null;
    salePrice?: number;
    paymentMethod?: 'cash' | 'installment';
    invoiceNumber?: string | null;
  };
}

const COLORS = ['Đỏ', 'Xanh', 'Trắng', 'Đen', 'Xám'];

export function parsePriceInput(raw: string): number | null {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return null;
  if (trimmed.startsWith('-')) return null;
  // Normalize: strip whitespace, treat comma as decimal separator
  const compactUnit = trimmed.replace(/\s+/g, '').replace(',', '.');
  // "42tr" / "42.5tr" / "42trieu" / "42triệu"
  const trMatch = compactUnit.match(/^(\d+(?:\.\d+)?)(tr|trieu|triệu)$/);
  if (trMatch && trMatch[1]) {
    const n = Number.parseFloat(trMatch[1]);
    if (!Number.isFinite(n)) return null;
    const value = Math.round(n * 1_000_000);
    return validatePrice(value);
  }
  if (/^\d+$/.test(compactUnit)) {
    return validatePrice(Number.parseInt(compactUnit, 10));
  }
  return null;
}

function validatePrice(n: number): number | null {
  if (!Number.isFinite(n)) return null;
  if (n < 5_000_000) return null;
  if (n > 5_000_000_000) return null;
  return n;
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

/** Entry point — callback l.close:<id> */
export async function handleCloseStart(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  leadId: string,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const state: CloseState = { step: 1, leadId, inputs: {} };
  await sessionRepo.upsert(chatId, user.id, `close_purchase:${leadId}`, state);
  await promptVehicle(chatId, env);
}

async function promptVehicle(chatId: string, env: CloudflareBindings): Promise<void> {
  const db = createDb(env.DB);
  const models = await db
    .select({ id: vehicleModels.id, name: vehicleModels.name })
    .from(vehicleModels)
    .where(eq(vehicleModels.active, true));
  const rows: Array<Array<{ text: string; callback_data: string }>> = models.map((m) => [
    { text: m.name, callback_data: encodeCallback('cp.veh', [m.id]) },
  ]);
  rows.push([{ text: '↩ Hủy', callback_data: encodeCallback('cp.cancel') }]);
  await sendTelegramMessage(
    chatId,
    '🎉 <b>Chốt xe — Bước 1/6</b>\n\nChọn mẫu xe:',
    env.TELEGRAM_BOT_TOKEN,
    { replyMarkup: { inline_keyboard: rows } },
  );
}

async function promptColor(chatId: string, env: CloudflareBindings): Promise<void> {
  const rows = [
    COLORS.map((c) => ({ text: c, callback_data: encodeCallback('cp.color', [c]) })),
    [
      { text: '⏭ Bỏ qua', callback_data: encodeCallback('cp.color', ['__skip__']) },
      { text: '↩ Hủy', callback_data: encodeCallback('cp.cancel') },
    ],
  ];
  await sendTelegramMessage(
    chatId,
    '🎨 <b>Bước 2/6</b>\n\nChọn màu:',
    env.TELEGRAM_BOT_TOKEN,
    { replyMarkup: { inline_keyboard: rows } },
  );
}

async function promptPrice(
  chatId: string,
  env: CloudflareBindings,
  hint?: string,
): Promise<void> {
  const lines = [
    '💰 <b>Bước 3/6</b>',
    '',
    'Nhập giá bán (VNĐ). Ví dụ: <code>42000000</code>, <code>42tr</code>, hoặc <code>42.5tr</code>.',
  ];
  if (hint) {
    lines.push('');
    lines.push(hint);
  }
  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN);
}

async function promptPayment(chatId: string, env: CloudflareBindings): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '💳 <b>Bước 4/6</b>\n\nPhương thức thanh toán?',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '💵 Tiền mặt', callback_data: encodeCallback('cp.pay', ['cash']) },
            { text: '💳 Trả góp', callback_data: encodeCallback('cp.pay', ['installment']) },
          ],
          [{ text: '↩ Hủy', callback_data: encodeCallback('cp.cancel') }],
        ],
      },
    },
  );
}

async function promptInvoice(chatId: string, env: CloudflareBindings): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '🧾 <b>Bước 5/6</b>\n\nSố hóa đơn (tùy chọn). Gõ mã hoặc bấm Bỏ qua:',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: skipOrCancelKeyboard(
        encodeCallback('cp.inv.skip'),
        encodeCallback('cp.cancel'),
      ),
    },
  );
}

async function promptConfirm(
  chatId: string,
  state: CloseState,
  env: CloudflareBindings,
): Promise<void> {
  const db = createDb(env.DB);
  const model = state.inputs.vehicleModelId
    ? await db
        .select({ name: vehicleModels.name })
        .from(vehicleModels)
        .where(eq(vehicleModels.id, state.inputs.vehicleModelId))
        .limit(1)
    : [];
  const vehicleName = model[0]?.name ?? 'Không rõ';
  const priceStr = state.inputs.salePrice ? formatVND(state.inputs.salePrice) : '?';
  const pay = state.inputs.paymentMethod === 'installment' ? 'Trả góp' : 'Tiền mặt';
  const lines = [
    '✅ <b>Bước 6/6 — Xác nhận</b>',
    '',
    `🏍 Xe: ${vehicleName}${state.inputs.color ? ` — ${state.inputs.color}` : ''}`,
    `💰 Giá: ${priceStr} (${pay})`,
  ];
  if (state.inputs.invoiceNumber) lines.push(`🧾 HĐ: ${state.inputs.invoiceNumber}`);
  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
    replyMarkup: confirmKeyboard(
      encodeCallback('cp.confirm'),
      encodeCallback('cp.cancel'),
    ),
  });
}

/** Callback dispatcher — called from webhook when parsed.action starts with cp. */
export async function handleCloseCallback(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  action: string,
  args: string[],
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);

  // Global cancel — works at any step (even if session missing)
  if (action === 'cp.cancel') {
    await sessionRepo.clear(chatId);
    await sendTelegramMessage(chatId, '↩ Đã hủy chốt xe.', env.TELEGRAM_BOT_TOKEN);
    return;
  }

  const session = await sessionRepo.get<CloseState>(chatId);
  if (!session || !session.stateKey.startsWith('close_purchase:')) {
    await sendTelegramMessage(
      chatId,
      'Phiên đã hết hạn. Bắt đầu lại từ /menu.',
      env.TELEGRAM_BOT_TOKEN,
    );
    return;
  }
  const state = session.stateData;
  const leadId = state.leadId;

  if (action === 'cp.veh') {
    if (!args[0]) return;
    state.inputs.vehicleModelId = args[0];
    state.step = 2;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptColor(chatId, env);
    return;
  }
  if (action === 'cp.color') {
    state.inputs.color = args[0] === '__skip__' ? null : args[0] ?? null;
    state.step = 3;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptPrice(chatId, env);
    return;
  }
  if (action === 'cp.pay') {
    const pay = args[0];
    if (pay !== 'cash' && pay !== 'installment') return;
    state.inputs.paymentMethod = pay;
    state.step = 5;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptInvoice(chatId, env);
    return;
  }
  if (action === 'cp.inv.skip') {
    state.inputs.invoiceNumber = null;
    state.step = 6;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptConfirm(chatId, state, env);
    return;
  }
  if (action === 'cp.confirm') {
    const i = state.inputs;
    if (!i.vehicleModelId || !i.salePrice || !i.paymentMethod) {
      await sendTelegramMessage(
        chatId,
        'Thiếu thông tin. Bắt đầu lại từ /menu.',
        env.TELEGRAM_BOT_TOKEN,
      );
      await sessionRepo.clear(chatId);
      return;
    }
    try {
      // color is required by Zod schema but the service normalizes undefined/null
      // to null — cast so we can pass null when the user skipped color.
      const serviceInput = {
        vehicleModelId: i.vehicleModelId,
        color: i.color ?? null,
        salePrice: i.salePrice,
        paymentMethod: i.paymentMethod,
        invoiceNumber: i.invoiceNumber ?? null,
      } as unknown as ClosePurchaseInput;
      await closePurchaseService(buildDeps(env), user, leadId, serviceInput);
      await sessionRepo.clear(chatId);
      await sendTelegramMessage(chatId, '🎉 Chốt xe thành công!', env.TELEGRAM_BOT_TOKEN);
      await handleLeadDetail(chatId, user, env, leadId);
    } catch (e: any) {
      const code = e?.code ?? '';
      let msg = 'Có lỗi xảy ra.';
      if (code === 'not_found') msg = 'Lead không tồn tại.';
      else if (code === 'forbidden') msg = 'Bạn không có quyền.';
      else if (code === 'bad_request' || code === 'conflict') msg = e.message ?? msg;
      await sendTelegramMessage(chatId, msg, env.TELEGRAM_BOT_TOKEN);
      if (!code) console.error('[closePurchase]', e);
    }
    return;
  }
}

/** Called from routeText when session is close_purchase:* */
export async function handleCloseText(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  session: Session<CloseState>,
  text: string,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const state = session.stateData;

  if (state.step === 3) {
    // price input
    const price = parsePriceInput(text);
    if (price == null) {
      await promptPrice(
        chatId,
        env,
        '⚠ Giá không hợp lệ. Phải từ 5tr đến 5 tỷ VNĐ. Thử lại:',
      );
      return;
    }
    state.inputs.salePrice = price;
    state.step = 4;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptPayment(chatId, env);
    return;
  }
  if (state.step === 5) {
    // invoice text (user gõ, không bấm skip)
    state.inputs.invoiceNumber = text.trim() || null;
    state.step = 6;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptConfirm(chatId, state, env);
    return;
  }
  // Other steps don't expect text input
  await sendTelegramMessage(
    chatId,
    'Vui lòng dùng các nút bên trên, hoặc /cancel để hủy.',
    env.TELEGRAM_BOT_TOKEN,
  );
}
