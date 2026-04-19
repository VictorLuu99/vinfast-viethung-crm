import { eq } from 'drizzle-orm';
import { branches } from '@crm/db';
import { sendTelegramMessage } from '@crm/telegram/client';
import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { createDb } from '../../../lib/db.js';
import { createReportsRepo } from '../../reports/repo.js';
import { encodeCallback } from '../router.js';

function currentYearMonth(): { year: number; month: number } {
  const d = new Date();
  return { year: d.getFullYear(), month: d.getMonth() + 1 };
}

function prevYearMonth(year: number, month: number): { year: number; month: number } {
  if (month === 1) return { year: year - 1, month: 12 };
  return { year, month: month - 1 };
}

function fmtMonth(year: number, month: number): string {
  return `${String(month).padStart(2, '0')}/${year}`;
}

/** Personal monthly report. If year/month omitted, uses current month. */
export async function handlePersonalReport(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
  year?: number,
  month?: number,
): Promise<void> {
  const db = createDb(env.DB);
  const ym = year && month ? { year, month } : currentYearMonth();
  const repo = createReportsRepo(db);
  const stats = await repo.getSaleMonthlyStats(user.id, ym.year, ym.month);

  const lines = [
    `📊 <b>Báo cáo của ${user.displayName}</b> — tháng ${fmtMonth(ym.year, ym.month)}`,
    ``,
    `📥 Lead tiếp nhận: <b>${stats.accepted}</b>`,
    `✅ Đã chốt: <b>${stats.purchased}</b> xe`,
    `📈 Close rate: <b>${stats.closeRate}%</b>`,
    `🔴 Lead nóng đang xử lý: ${stats.hotInProgress}`,
    `⏰ Lead quá 24h chưa update: ${stats.stale24h}`,
  ];

  const prev = prevYearMonth(ym.year, ym.month);
  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
    replyMarkup: {
      inline_keyboard: [
        [
          {
            text: '📅 Tháng trước',
            callback_data: encodeCallback('rp.prev', [String(prev.year), String(prev.month)]),
          },
          { text: '🏆 Xếp hạng branch', callback_data: encodeCallback('rp.board') },
        ],
        [{ text: '🏠 Menu', callback_data: encodeCallback('menu') }],
      ],
    },
  });
}

/** Branch leaderboard for current month. */
export async function handleLeaderboard(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  if (!user.branchId) {
    await sendTelegramMessage(
      chatId,
      'Bạn chưa thuộc chi nhánh nào.',
      env.TELEGRAM_BOT_TOKEN,
      {
        replyMarkup: {
          inline_keyboard: [
            [
              { text: '📊 Báo cáo tôi', callback_data: encodeCallback('rp.me') },
              { text: '🏠 Menu', callback_data: encodeCallback('menu') },
            ],
          ],
        },
      },
    );
    return;
  }

  const db = createDb(env.DB);
  const repo = createReportsRepo(db);
  const ym = currentYearMonth();
  const board = await repo.getBranchLeaderboard(user.branchId, ym.year, ym.month);

  const branchRow = await db
    .select({ name: branches.name })
    .from(branches)
    .where(eq(branches.id, user.branchId))
    .limit(1);
  const branchName = branchRow[0]?.name ?? 'Chi nhánh';

  const lines: string[] = [
    `🏆 <b>Top Sale chi nhánh ${branchName}</b> — tháng ${fmtMonth(ym.year, ym.month)}`,
    ``,
  ];

  if (board.length === 0) {
    lines.push('Chưa có dữ liệu tháng này.');
  } else {
    const medals = ['🥇', '🥈', '🥉'];
    board.forEach((row, i) => {
      const prefix = i < 3 ? medals[i] : `${i + 1}.`;
      const youMarker = row.saleId === user.id ? ' 🎯 bạn' : '';
      lines.push(
        `${prefix} ${row.displayName} — ${row.purchased} xe (close rate ${row.closeRate}%)${youMarker}`,
      );
    });
  }

  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, {
    replyMarkup: {
      inline_keyboard: [
        [
          { text: '📊 Báo cáo tôi', callback_data: encodeCallback('rp.me') },
          { text: '🏠 Menu', callback_data: encodeCallback('menu') },
        ],
      ],
    },
  });
}
