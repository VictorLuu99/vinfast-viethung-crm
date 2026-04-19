import type { TelegramInlineKeyboard } from '@crm/telegram/client';
import { encodeCallback } from './router.js';

type Btn = { text: string; callback_data?: string; url?: string };

export function mainMenuKeyboard(role: string, appUrl?: string): TelegramInlineKeyboard {
  if (role === 'sale') {
    return {
      inline_keyboard: [
        [
          { text: '📋 Lead của tôi', callback_data: encodeCallback('ml.tab', ['active', '1']) },
          { text: '🔍 Tra khách', callback_data: encodeCallback('cs.start') },
        ],
        [
          { text: '📊 Báo cáo tôi', callback_data: encodeCallback('rp.me') },
          { text: '🏆 Xếp hạng', callback_data: encodeCallback('rp.board') },
        ],
      ],
    };
  }
  if (role === 'marketing') {
    return {
      inline_keyboard: [
        [
          { text: '➕ Tạo lead mới', callback_data: encodeCallback('nl.start') },
          { text: '🔍 Tra khách', callback_data: encodeCallback('cs.start') },
        ],
      ],
    };
  }
  // admin / super_admin
  return { inline_keyboard: [[{ text: '🔗 Mở CRM', url: appUrl ?? 'https://example.com' }]] };
}

export function homeBackRow(backCallback?: string): Btn[] {
  const row: Btn[] = [];
  if (backCallback) row.push({ text: '⬅ Quay lại', callback_data: backCallback });
  row.push({ text: '🏠 Menu', callback_data: encodeCallback('menu') });
  return row;
}

export function priorityKeyboard(leadId: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: '🔥 Nóng', callback_data: encodeCallback('l.pr', [leadId, 'hot']) },
        { text: '🟡 Ấm', callback_data: encodeCallback('l.pr', [leadId, 'warm']) },
        { text: '🔵 Lạnh', callback_data: encodeCallback('l.pr', [leadId, 'cold']) },
      ],
    ],
  };
}

// Phase 0: use the REAL LEAD_STATUSES enum values with Vietnamese labels.
// Excludes 'uncontacted' (pre-accept), 'new' (immediate post-accept),
// 'purchased', 'lost' (terminal — handled separately).
const STATUS_FLOW = [
  { key: 'no_answer', label: '📵 Không bắt máy' },
  { key: 'considering', label: '🤔 Đang cân nhắc' },
  { key: 'visited', label: '🏪 Đã ghé showroom' },
  { key: 'closing', label: '🤝 Đang chốt' },
  { key: 'installment', label: '💳 Trả góp' },
  { key: 'deposit', label: '💰 Đặt cọc' },
  { key: 'waiting_stock', label: '🚚 Chờ xe' },
];

export function statusKeyboard(leadId: string, currentStatus: string): TelegramInlineKeyboard {
  const rows: Btn[][] = [];
  const available = STATUS_FLOW.filter(s => s.key !== currentStatus);
  for (let i = 0; i < available.length; i += 2) {
    rows.push(
      available.slice(i, i + 2).map(s => ({
        text: s.label,
        callback_data: encodeCallback('l.st', [leadId, s.key]),
      })),
    );
  }
  // Purchase + Lost row only for non-terminal leads
  if (currentStatus !== 'purchased' && currentStatus !== 'lost') {
    rows.push([
      { text: '🎉 Chốt xe', callback_data: encodeCallback('l.close', [leadId]) },
      { text: '❌ Mất lead', callback_data: encodeCallback('l.lost', [leadId]) },
    ]);
  }
  return { inline_keyboard: rows };
}

export function leadDetailKeyboard(
  leadId: string,
  currentStatus: string,
  canAccept: boolean,
): TelegramInlineKeyboard {
  const rows: Btn[][] = [];
  if (canAccept) {
    rows.push([{ text: '✅ Tiếp nhận', callback_data: encodeCallback('l.acc', [leadId]) }]);
  }
  rows.push(...statusKeyboard(leadId, currentStatus).inline_keyboard);
  rows.push(priorityKeyboard(leadId).inline_keyboard[0]!);
  rows.push([
    { text: '📝 Thêm ghi chú', callback_data: encodeCallback('l.note', [leadId]) },
    { text: '✏ Sửa thông tin', callback_data: encodeCallback('l.edit', [leadId]) },
  ]);
  rows.push(homeBackRow(encodeCallback('ml.tab', ['active', '1'])));
  return { inline_keyboard: rows };
}

export function confirmKeyboard(yesCb: string, noCb: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: '✅ Xác nhận', callback_data: yesCb },
        { text: '↩ Hủy', callback_data: noCb },
      ],
    ],
  };
}

export function leadAssignedDmKeyboard(leadId: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: '✅ Tiếp nhận', callback_data: encodeCallback('l.acc', [leadId]) },
        { text: '🔥 Đánh dấu Nóng', callback_data: encodeCallback('l.pr', [leadId, 'hot']) },
      ],
      [
        { text: '📝 Thêm ghi chú', callback_data: encodeCallback('l.note', [leadId]) },
        { text: '📋 Xem chi tiết', callback_data: encodeCallback('l.det', [leadId]) },
      ],
    ],
  };
}

// DM to sale for stale-24h / hot-3d reminders.
// Keep to a single button: open the lead detail where the sale can pick any
// status transition using the full keyboard. This avoids guessing a specific
// status mapping from a generic "followed up" button.
export function staleReminderDmKeyboard(leadId: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [
      [{ text: '📋 Xem lead', callback_data: encodeCallback('l.det', [leadId]) }],
    ],
  };
}

// DM to admin on hot-3d escalation. Admins use the web app, not the bot — so
// this is a URL button that deep-links into the CRM with the lead pre-opened.
export function hotLeadAdminEscalateKeyboard(
  leadId: string,
  appUrl?: string,
): TelegramInlineKeyboard {
  const base = appUrl ?? 'https://example.com';
  return {
    inline_keyboard: [[{ text: '📋 Xem trong app', url: `${base}/leads?open=${leadId}` }]],
  };
}

export function skipOrCancelKeyboard(skipCb: string, cancelCb: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: '⏭ Bỏ qua', callback_data: skipCb },
        { text: '↩ Hủy', callback_data: cancelCb },
      ],
    ],
  };
}
