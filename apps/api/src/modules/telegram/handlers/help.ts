import type { CloudflareBindings } from '../../../env.js';
import type { TelegramUser } from '../auth.js';
import { sendTelegramMessage } from '@crm/telegram/client';

export async function handleHelp(
  chatId: string,
  user: TelegramUser,
  env: CloudflareBindings,
): Promise<void> {
  const lines = ['<b>Các lệnh có thể dùng:</b>', ''];

  // Public commands
  lines.push('/start — Lấy Chat ID');
  lines.push('/id — Hiện Chat ID');
  lines.push('/menu — Mở menu chính');
  lines.push('/cancel — Hủy thao tác đang làm');
  lines.push('/help — Trợ giúp (tin này)');

  if (user.role === 'sale') {
    lines.push('/mylead — Lead được giao cho bạn');
    lines.push('/report — Báo cáo cá nhân');
  } else if (user.role === 'marketing') {
    lines.push('/newlead — Tạo lead mới');
  }

  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN);
}
