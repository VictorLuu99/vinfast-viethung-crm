import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb } from '../../../lib/db.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createSessionRepo } from '../session.js';
import { encodeCallback } from '../router.js';

const PHONE_REGEX = /^\d{9,11}$/;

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

const TERMINAL_STATUSES = ['purchased', 'lost'];

function formatDate(ms: number): string {
  const d = new Date(ms);
  const dd = String(d.getDate()).padStart(2, '0');
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  return `${dd}/${mm}`;
}

/** Called when user clicks 🔍 Tra khách (cs.start callback). */
export async function handleCustomerSearchStart(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  const db = createDb(env.DB);
  await createSessionRepo(db).upsert(chatId, user.id, 'customer_search', {});
  await sendTelegramMessage(
    chatId,
    '🔍 <b>Tra cứu khách hàng</b>\n\nNhập số điện thoại (9-11 chữ số):',
    env.TELEGRAM_BOT_TOKEN,
    {
      replyMarkup: {
        inline_keyboard: [
          [{ text: '↩ Hủy', callback_data: encodeCallback('cs.cancel') }],
        ],
      },
    },
  );
}

/** cs.cancel callback — clear the session and confirm. */
export async function handleCustomerSearchCancel(
  chatId: string,
  _user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  const db = createDb(env.DB);
  await createSessionRepo(db).clear(chatId);
  await sendTelegramMessage(chatId, '↩ Đã hủy.', env.TELEGRAM_BOT_TOKEN);
}

/** Text input received while session.stateKey === 'customer_search'. */
export async function handleCustomerSearchText(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  text: string,
): Promise<void> {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const phone = text.trim();

  if (!PHONE_REGEX.test(phone)) {
    await sendTelegramMessage(
      chatId,
      '⚠ Số điện thoại không hợp lệ. Phải từ 9 đến 11 chữ số. Thử lại hoặc /cancel.',
      env.TELEGRAM_BOT_TOKEN,
    );
    // Keep session — user can retry
    return;
  }

  const customersRepo = createCustomersRepo(db);
  const customer = await customersRepo.findByPhone(phone);
  await sessionRepo.clear(chatId);

  if (!customer) {
    const rows: Array<Array<{ text: string; callback_data: string }>> = [];
    if (user.role === 'marketing') {
      rows.push([
        { text: '➕ Tạo lead mới', callback_data: encodeCallback('nl.start') },
      ]);
    }
    rows.push([{ text: '🏠 Menu', callback_data: encodeCallback('menu') }]);
    await sendTelegramMessage(
      chatId,
      `🔍 Không tìm thấy khách với số <code>${phone}</code>.\n\nChưa có khách với số này.`,
      env.TELEGRAM_BOT_TOKEN,
      { replyMarkup: { inline_keyboard: rows } },
    );
    return;
  }

  // Found — build summary. Repo returns UNORDERED leads; sort DESC by createdAt.
  const allLeads = await customersRepo.listLeadsForCustomer(customer.id);
  const sortedLeads = [...allLeads].sort((a, b) => b.createdAt - a.createdAt);
  const recent = sortedLeads.slice(0, 3);
  const activeLead = sortedLeads.find((l) => !TERMINAL_STATUSES.includes(l.status));

  const lines = [
    `👤 <b>${customer.fullName ?? 'Chưa có tên'}</b>`,
    `📱 ${customer.phone}`,
  ];
  if (customer.area) lines.push(`📍 ${customer.area}`);
  lines.push(`📊 Tổng lead: ${customer.totalLeads ?? allLeads.length}`);
  lines.push(`🎯 Đã mua xe: ${customer.hasPurchased ? 'Đã chốt' : 'Chưa'}`);
  if (recent.length > 0) {
    lines.push('', '<b>Lead gần nhất:</b>');
    recent.forEach((l) => {
      const status = STATUS_SHORT[l.status] ?? l.status;
      lines.push(`• ${status} — ${formatDate(l.createdAt)}`);
    });
  }

  const rows: Array<Array<{ text: string; callback_data: string }>> = [];
  if (activeLead) {
    rows.push([
      {
        text: '📋 Xem lead hiện tại',
        callback_data: encodeCallback('l.det', [activeLead.id]),
      },
    ]);
  }
  rows.push([{ text: '🏠 Menu', callback_data: encodeCallback('menu') }]);

  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
    replyMarkup: { inline_keyboard: rows },
  });
}
