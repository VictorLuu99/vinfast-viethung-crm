import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb, type AppDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import { createLeadService } from '../../leads/service.js';
import { createSessionRepo, type Session } from '../session.js';
import { encodeCallback } from '../router.js';
import { leadSources, vehicleModels, users as usersTable } from '@crm/db';
import { eq, and } from 'drizzle-orm';
import { normalizePhone } from '@crm/shared/utils/phone';

export interface NewLeadState {
  step: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8;
  inputs: {
    phone?: string;
    fullName?: string;
    area?: string | null;
    sourceId?: string;
    priority?: 'hot' | 'warm' | 'cold';
    vehicleModelIds?: string[];
    assignToSaleId?: string;
    /** Set when step-1 phone lookup hit an existing customer. */
    dupCustomerId?: string;
  };
}

const TERMINAL_STATUSES = ['purchased', 'lost'];

const STATUS_SHORT: Record<string, string> = {
  uncontacted: 'chưa liên hệ',
  new: 'đã tiếp nhận',
  no_answer: 'không bắt máy',
  considering: 'đang cân nhắc',
  visited: 'đã ghé',
  closing: 'đang chốt',
  installment: 'trả góp',
  deposit: 'đặt cọc',
  waiting_stock: 'chờ xe',
  purchased: 'đã chốt',
  lost: 'đã mất',
};

const PRIORITY_LABEL: Record<'hot' | 'warm' | 'cold', string> = {
  hot: '🔴 Nóng',
  warm: '🟡 Ấm',
  cold: '🔵 Lạnh',
};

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

function hasCreatePermission(role: string): boolean {
  return role === 'marketing' || role === 'super_admin' || role === 'admin';
}

async function loadActiveSources(db: AppDb) {
  return db
    .select({ id: leadSources.id, name: leadSources.name, icon: leadSources.icon })
    .from(leadSources)
    .where(eq(leadSources.active, true));
}

async function loadActiveVehicles(db: AppDb) {
  return db
    .select({ id: vehicleModels.id, name: vehicleModels.name })
    .from(vehicleModels)
    .where(eq(vehicleModels.active, true));
}

async function loadActiveSales(db: AppDb, branchId: string | null) {
  const conds = [eq(usersTable.role, 'sale'), eq(usersTable.active, true)];
  if (branchId) conds.push(eq(usersTable.branchId, branchId));
  return db
    .select({ id: usersTable.id, displayName: usersTable.displayName })
    .from(usersTable)
    .where(and(...conds));
}

/* -------------------------------------------------------------------------
 * Prompts
 * ------------------------------------------------------------------------- */

async function promptPhone(chatId: string, env: CloudflareBindings, hint?: string): Promise<void> {
  const lines = [
    '➕ <b>Tạo lead mới — Bước 1/8</b>',
    '',
    'Nhập số điện thoại khách (9-11 chữ số):',
  ];
  if (hint) {
    lines.push('');
    lines.push(hint);
  }
  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
    replyMarkup: {
      inline_keyboard: [[{ text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') }]],
    },
  });
}

async function promptName(chatId: string, env: CloudflareBindings): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '👤 <b>Bước 2/8 — Tên khách</b>\n\nNhập họ tên khách:',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [[{ text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') }]],
      },
    },
  );
}

async function promptArea(chatId: string, env: CloudflareBindings): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '📍 <b>Bước 3/8 — Khu vực</b>\n\nNhập khu vực của khách, hoặc bấm Bỏ qua:',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '⏭ Bỏ qua', callback_data: encodeCallback('nl.skip.area') },
            { text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') },
          ],
        ],
      },
    },
  );
}

async function promptSource(chatId: string, env: CloudflareBindings): Promise<void> {
  const db = createDb(env.DB);
  const sources = await loadActiveSources(db);
  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  for (let i = 0; i < sources.length; i += 2) {
    rows.push(
      sources.slice(i, i + 2).map((s) => ({
        text: `${s.icon ? s.icon + ' ' : ''}${s.name}`,
        callback_data: encodeCallback('nl.src', [s.id]),
      })),
    );
  }
  rows.push([{ text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') }]);
  await sendTelegramMessage(
    chatId,
    '🏷 <b>Bước 4/8 — Nguồn lead</b>\n\nChọn nguồn:',
    env.TELEGRAM_BOT_TOKEN,
    { replyMarkup: { inline_keyboard: rows } },
  );
}

async function promptPriority(chatId: string, env: CloudflareBindings): Promise<void> {
  await sendTelegramMessage(
    chatId,
    '⚡ <b>Bước 5/8 — Ưu tiên</b>\n\nChọn mức độ ưu tiên:',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '🔴 Nóng', callback_data: encodeCallback('nl.prio', ['hot']) },
            { text: '🟡 Ấm', callback_data: encodeCallback('nl.prio', ['warm']) },
            { text: '🔵 Lạnh', callback_data: encodeCallback('nl.prio', ['cold']) },
          ],
          [{ text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') }],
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
  const models = await loadActiveVehicles(db);
  const rows: Array<Array<{ text: string; callback_data: string }>> = models.map((m) => [
    {
      text: (selected.includes(m.id) ? '✓ ' : '') + m.name,
      callback_data: encodeCallback('nl.veh', [m.id]),
    },
  ]);
  rows.push([
    { text: '✅ Xong', callback_data: encodeCallback('nl.vdone') },
    { text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') },
  ]);
  await sendTelegramMessage(
    chatId,
    '🏍 <b>Bước 6/8 — Xe quan tâm</b>\n\nBấm để chọn/bỏ chọn (có thể nhiều), xong bấm Xong:',
    env.TELEGRAM_BOT_TOKEN,
    { replyMarkup: { inline_keyboard: rows } },
  );
}

async function promptAssign(
  chatId: string,
  env: CloudflareBindings,
  user: TelegramUser,
): Promise<void> {
  const db = createDb(env.DB);
  const sales = await loadActiveSales(db, user.branchId);
  if (sales.length === 0) {
    // Fallback: no sale in branch — list all active sales
    const all = await loadActiveSales(db, null);
    sales.push(...all);
  }
  if (sales.length === 0) {
    const sessionRepo = createSessionRepo(db);
    await sessionRepo.clear(chatId);
    await sendTelegramMessage(
      chatId,
      '❌ Không có Sale active nào trong hệ thống. Liên hệ admin để thêm Sale trước khi tạo lead.',
      env.TELEGRAM_BOT_TOKEN,
    );
    return;
  }
  const rows: Array<Array<{ text: string; callback_data: string }>> = sales.map((s) => [
    { text: s.displayName, callback_data: encodeCallback('nl.sale', [s.id]) },
  ]);
  rows.push([{ text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') }]);
  await sendTelegramMessage(
    chatId,
    '👨‍💼 <b>Bước 7/8 — Giao cho sale</b>\n\nChọn sale nhận lead:',
    env.TELEGRAM_BOT_TOKEN,
    { replyMarkup: { inline_keyboard: rows } },
  );
}

async function promptConfirm(
  chatId: string,
  env: CloudflareBindings,
  state: NewLeadState,
): Promise<void> {
  const db = createDb(env.DB);
  const i = state.inputs;
  const [sourceRow] = i.sourceId
    ? await db
        .select({ name: leadSources.name })
        .from(leadSources)
        .where(eq(leadSources.id, i.sourceId))
        .limit(1)
    : [];
  const vehicleNames: string[] = [];
  if (i.vehicleModelIds && i.vehicleModelIds.length > 0) {
    const models = await loadActiveVehicles(db);
    const byId = new Map(models.map((m) => [m.id, m.name]));
    for (const id of i.vehicleModelIds) {
      vehicleNames.push(byId.get(id) ?? id);
    }
  }
  let saleName = '—';
  if (i.assignToSaleId) {
    const [row] = await db
      .select({ displayName: usersTable.displayName })
      .from(usersTable)
      .where(eq(usersTable.id, i.assignToSaleId))
      .limit(1);
    saleName = row?.displayName ?? i.assignToSaleId;
  }

  const lines = [
    '✅ <b>Bước 8/8 — Xác nhận tạo lead</b>',
    '',
    `📱 ${i.phone ?? '—'}`,
    `👤 ${i.fullName ?? '—'}`,
  ];
  if (i.area) lines.push(`📍 ${i.area}`);
  lines.push(`🏷 Nguồn: ${sourceRow?.name ?? '—'}`);
  if (i.priority) lines.push(`Ưu tiên: ${PRIORITY_LABEL[i.priority]}`);
  if (vehicleNames.length > 0) lines.push(`🏍 Quan tâm: ${vehicleNames.join(', ')}`);
  lines.push(`👨‍💼 Giao cho: ${saleName}`);
  if (i.dupCustomerId) lines.push('', '⚠ Sẽ gộp vào khách đã có');
  lines.push('', 'Bấm Tạo để hoàn tất.');

  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '✅ Tạo', callback_data: encodeCallback('nl.confirm') },
          { text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') },
        ],
      ],
    },
  });
}

async function showDuplicateWarning(
  chatId: string,
  env: CloudflareBindings,
  phone: string,
  customerFullName: string | null,
  activeLeadStatus: string | null,
): Promise<void> {
  const statusText = activeLeadStatus
    ? STATUS_SHORT[activeLeadStatus] ?? activeLeadStatus
    : 'không có';
  const name = customerFullName && customerFullName.length > 0 ? customerFullName : '(chưa có tên)';
  const lines = [
    `⚠ Đã có khách với số <code>${phone}</code>: <b>${name}</b>.`,
    `Lead hiện tại: ${statusText}`,
    '',
    'Bạn muốn làm gì?',
  ];
  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '📋 Xem khách cũ', callback_data: encodeCallback('nl.dup.view') },
          { text: '➕ Tiếp tục tạo', callback_data: encodeCallback('nl.dup.continue') },
        ],
        [{ text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') }],
      ],
    },
  });
}

/* -------------------------------------------------------------------------
 * Entry
 * ------------------------------------------------------------------------- */

/** Entry point — `/newlead` command or nl.start callback. */
export async function handleNewLeadStart(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  if (!hasCreatePermission(user.role)) {
    await sendTelegramMessage(
      chatId,
      'Bạn không có quyền tạo lead mới.',
      env.TELEGRAM_BOT_TOKEN,
    );
    return;
  }
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const state: NewLeadState = { step: 1, inputs: {} };
  await sessionRepo.upsert(chatId, user.id, 'create_lead', state);
  await promptPhone(chatId, env);
}

/* -------------------------------------------------------------------------
 * Callback dispatcher
 * ------------------------------------------------------------------------- */

export async function handleNewLeadCallback(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  action: string,
  args: string[],
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);

  // Global cancel — works at any step, even if session missing.
  if (action === 'nl.cancel') {
    await sessionRepo.clear(chatId);
    await sendTelegramMessage(chatId, '↩ Đã hủy tạo lead.', env.TELEGRAM_BOT_TOKEN);
    return;
  }

  const session = await sessionRepo.get<NewLeadState>(chatId);
  if (!session || session.stateKey !== 'create_lead') {
    await sendTelegramMessage(
      chatId,
      'Phiên đã hết hạn. Bắt đầu lại từ /menu.',
      env.TELEGRAM_BOT_TOKEN,
    );
    return;
  }
  const state = session.stateData;

  // Step 1 duplicate-flow branches
  if (action === 'nl.dup.view') {
    if (!state.inputs.dupCustomerId) return;
    const customersRepo = createCustomersRepo(db);
    const customer = await customersRepo.getById(state.inputs.dupCustomerId);
    if (!customer) {
      await sendTelegramMessage(chatId, 'Không tìm thấy khách.', env.TELEGRAM_BOT_TOKEN);
      return;
    }
    const allLeads = await customersRepo.listLeadsForCustomer(customer.id);
    const sorted = [...allLeads].sort((a, b) => b.createdAt - a.createdAt);
    const recent = sorted.slice(0, 3);
    const lines: string[] = [];
    lines.push(`👤 <b>${customer.fullName ?? '(chưa có tên)'}</b>`);
    lines.push(`📱 ${customer.phone}`);
    if (customer.area) lines.push(`📍 ${customer.area}`);
    lines.push(`📊 Tổng lead: ${customer.totalLeads ?? allLeads.length}`);
    lines.push(`🎯 Đã mua xe: ${customer.hasPurchased ? 'Đã chốt' : 'Chưa'}`);
    if (recent.length > 0) {
      lines.push('', '<b>Lead gần nhất:</b>');
      recent.forEach((l) => {
        const status = STATUS_SHORT[l.status] ?? l.status;
        lines.push(`• ${status}`);
      });
    }
    await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
      replyMarkup: {
        inline_keyboard: [
          [
            { text: '➕ Tiếp tục tạo', callback_data: encodeCallback('nl.dup.continue') },
            { text: '↩ Hủy', callback_data: encodeCallback('nl.cancel') },
          ],
        ],
      },
    });
    return;
  }

  if (action === 'nl.dup.continue') {
    state.step = 2;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptName(chatId, env);
    return;
  }

  if (action === 'nl.skip.area') {
    state.inputs.area = null;
    state.step = 4;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptSource(chatId, env);
    return;
  }

  if (action === 'nl.src') {
    const sourceId = args[0];
    if (!sourceId) return;
    state.inputs.sourceId = sourceId;
    state.step = 5;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptPriority(chatId, env);
    return;
  }

  if (action === 'nl.prio') {
    const p = args[0];
    if (p !== 'hot' && p !== 'warm' && p !== 'cold') return;
    state.inputs.priority = p;
    state.inputs.vehicleModelIds = state.inputs.vehicleModelIds ?? [];
    state.step = 6;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptVehicles(chatId, env, state.inputs.vehicleModelIds);
    return;
  }

  if (action === 'nl.veh') {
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

  if (action === 'nl.vdone') {
    state.step = 7;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptAssign(chatId, env, user);
    return;
  }

  if (action === 'nl.sale') {
    const saleId = args[0];
    if (!saleId) return;
    state.inputs.assignToSaleId = saleId;
    state.step = 8;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptConfirm(chatId, env, state);
    return;
  }

  if (action === 'nl.confirm') {
    const i = state.inputs;
    if (!i.phone || !i.fullName || !i.sourceId || !i.priority || !i.assignToSaleId) {
      await sendTelegramMessage(
        chatId,
        'Thiếu thông tin (chưa chọn Sale?). Bắt đầu lại từ /menu.',
        env.TELEGRAM_BOT_TOKEN,
      );
      await sessionRepo.clear(chatId);
      return;
    }
    try {
      await createLeadService(buildDeps(env), user, {
        phone: i.phone,
        fullName: i.fullName,
        area: i.area ?? null,
        sourceId: i.sourceId,
        priority: i.priority,
        vehicleModelIds: i.vehicleModelIds ?? [],
        assignToSaleId: i.assignToSaleId ?? null,
        mergeIntoCustomerId: i.dupCustomerId ?? null,
        adminNote: null,
      });
      await sessionRepo.clear(chatId);
      await sendTelegramMessage(
        chatId,
        '✅ Đã tạo lead và gán cho sale. Sale đã nhận thông báo.',
        env.TELEGRAM_BOT_TOKEN,
      );
    } catch (e: any) {
      const code = e?.code ?? '';
      let msg = 'Có lỗi xảy ra khi tạo lead.';
      if (code === 'bad_request') msg = e.message ?? msg;
      else if (code === 'not_found') msg = 'Không tìm thấy dữ liệu tham chiếu.';
      else if (code === 'forbidden') msg = 'Bạn không có quyền.';
      await sendTelegramMessage(chatId, msg, env.TELEGRAM_BOT_TOKEN);
      if (!code) console.error('[newLead]', e);
    }
    return;
  }
}

/* -------------------------------------------------------------------------
 * Text handler
 * ------------------------------------------------------------------------- */

export async function handleNewLeadText(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  session: Session<NewLeadState>,
  text: string,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const state = session.stateData;
  const trimmed = text.trim();

  if (state.step === 1) {
    // Validate raw 9-11 digits as per spec
    if (!/^\d{9,11}$/.test(trimmed)) {
      await promptPhone(
        chatId,
        env,
        '⚠ Số điện thoại không hợp lệ. Phải từ 9 đến 11 chữ số.',
      );
      return;
    }
    // Normalize to +84 canonical for DB lookups / service input
    let normalized: string;
    try {
      normalized = normalizePhone(trimmed);
    } catch {
      await promptPhone(chatId, env, '⚠ Số điện thoại không hợp lệ.');
      return;
    }

    const customersRepo = createCustomersRepo(db);
    const existing = await customersRepo.findByPhone(normalized);
    state.inputs.phone = normalized;

    if (existing) {
      state.inputs.dupCustomerId = existing.id;
      // Keep step=1 — user must pick view/continue/cancel.
      await sessionRepo.upsert(chatId, user.id, session.stateKey, state);

      const allLeads = await customersRepo.listLeadsForCustomer(existing.id);
      const activeLead = allLeads
        .filter((l) => !TERMINAL_STATUSES.includes(l.status))
        .sort((a, b) => b.createdAt - a.createdAt)[0];
      await showDuplicateWarning(
        chatId,
        env,
        normalized,
        existing.fullName ?? null,
        activeLead?.status ?? null,
      );
      return;
    }

    // No duplicate — advance to step 2
    state.step = 2;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptName(chatId, env);
    return;
  }

  if (state.step === 2) {
    if (trimmed.length === 0) {
      await sendTelegramMessage(
        chatId,
        '⚠ Tên không được để trống. Nhập lại:',
        env.TELEGRAM_BOT_TOKEN,
      );
      return;
    }
    state.inputs.fullName = trimmed;
    state.step = 3;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptArea(chatId, env);
    return;
  }

  if (state.step === 3) {
    state.inputs.area = trimmed.length > 0 ? trimmed : null;
    state.step = 4;
    await sessionRepo.upsert(chatId, user.id, session.stateKey, state);
    await promptSource(chatId, env);
    return;
  }

  // Steps 4-8 don't take text — nudge to use buttons.
  await sendTelegramMessage(
    chatId,
    'Vui lòng dùng các nút bên trên, hoặc /cancel để hủy.',
    env.TELEGRAM_BOT_TOKEN,
  );
}
