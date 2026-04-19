import { sendTelegramMessage } from '@crm/telegram/client';

export async function handleStart(
  chatId: string,
  firstName: string | undefined,
  botToken: string,
): Promise<void> {
  const name = firstName ?? 'bạn';
  const reply = [
    `Xin chào ${name}! 👋`,
    ``,
    `<b>Chat ID của bạn là:</b>`,
    `<code>${chatId}</code>`,
    ``,
    `📋 Copy số trên → mở CRM → vào mục <b>Telegram</b> → dán vào ô Chat ID → bấm Kết nối.`,
    ``,
    `Sau khi kết nối, bạn sẽ nhận thông báo lead mới, nhắc nhở và báo cáo qua đây.`,
  ].join('\n');
  await sendTelegramMessage(chatId, reply, botToken);
}

export async function handleIdCommand(chatId: string, botToken: string): Promise<void> {
  await sendTelegramMessage(chatId, `Chat ID của bạn: <code>${chatId}</code>`, botToken);
}
