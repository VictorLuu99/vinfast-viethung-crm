import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { encodeCallback } from '../router.js';
import { homeBackRow } from '../keyboards.js';

const TAB_STATUSES: Record<string, string[]> = {
  need: ['uncontacted'],
  active: [
    'new',
    'no_answer',
    'considering',
    'visited',
    'closing',
    'installment',
    'deposit',
    'waiting_stock',
  ],
  done: ['purchased', 'lost'],
};

const TAB_LABEL: Record<string, string> = {
  need: '🔥 Cần làm',
  active: '⏳ Đang xử lý',
  done: '✅ Đã chốt',
};

const PAGE_SIZE = 5;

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

export async function handleMyLeads(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  tab: string = 'active',
  page: number = 1,
): Promise<void> {
  const db = createDb(env.DB);
  const statuses = TAB_STATUSES[tab] ?? TAB_STATUSES.active!;
  const leadsRepo = createLeadsRepo(db);

  const { rows, total } = await leadsRepo.listByStatusesForSale({
    saleId: user.id,
    statuses,
    page,
    pageSize: PAGE_SIZE,
  });

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const lines = [
    `📋 <b>Lead của bạn</b>`,
    `Tab: ${TAB_LABEL[tab] ?? TAB_LABEL.active} (${total})`,
    ``,
  ];
  if (rows.length === 0) {
    lines.push('Chưa có lead nào trong tab này.');
  } else {
    rows.forEach((row, i) => {
      const { lead, customer } = row;
      const prioEmoji =
        lead.priority === 'hot' ? '🔴' : lead.priority === 'cold' ? '🔵' : '🟡';
      const name = customer.fullName ?? 'Chưa có tên';
      const statusShort = STATUS_SHORT[lead.status] ?? lead.status;
      lines.push(`${i + 1}. ${prioEmoji} ${name} — ${customer.phone} (${statusShort})`);
    });
    lines.push('', `Trang ${page}/${totalPages}`);
  }

  // Build keyboard
  const tabRow = (['need', 'active', 'done'] as const).map((t) => ({
    text: (t === tab ? '✓ ' : '') + TAB_LABEL[t],
    callback_data: encodeCallback('ml.tab', [t, '1']),
  }));
  const leadRows = rows.map((row, i) => [
    {
      text: `${i + 1}. ${row.customer.phone}`,
      callback_data: encodeCallback('l.det', [row.lead.id]),
    },
  ]);
  const pagRow: { text: string; callback_data: string }[] = [];
  if (page > 1) {
    pagRow.push({
      text: '⬅ Trước',
      callback_data: encodeCallback('ml.tab', [tab, String(page - 1)]),
    });
  }
  if (page < totalPages) {
    pagRow.push({
      text: 'Sau ➡',
      callback_data: encodeCallback('ml.tab', [tab, String(page + 1)]),
    });
  }

  const keyboard = {
    inline_keyboard: [
      tabRow,
      ...leadRows,
      ...(pagRow.length ? [pagRow] : []),
      homeBackRow(),
    ],
  };

  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
    replyMarkup: keyboard,
  });
}
