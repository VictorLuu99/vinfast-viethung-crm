import { sendTelegramMessage } from '@crm/telegram/client';
import type { TelegramUser } from '../auth.js';
import { mainMenuKeyboard } from '../keyboards.js';

export async function handleMenu(
  chatId: string,
  user: TelegramUser,
  botToken: string,
  appUrl?: string,
): Promise<void> {
  if (user.role === 'admin' || user.role === 'super_admin') {
    const text = `👋 Bạn vẫn nhận thông báo qua đây.\nCác thao tác quản trị vui lòng dùng website.`;
    await sendTelegramMessage(chatId, text, botToken, { replyMarkup: mainMenuKeyboard(user.role, appUrl) });
    return;
  }
  const greeting = `👋 Xin chào, <b>${user.displayName}</b>!\n\nBạn muốn làm gì?`;
  await sendTelegramMessage(chatId, greeting, botToken, { replyMarkup: mainMenuKeyboard(user.role) });
}
