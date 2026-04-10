import { Hono } from 'hono';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { sendTelegramMessage } from '@crm/telegram/client';

/**
 * Telegram Bot webhook handler.
 * When user sends /start to the bot, reply with their Chat ID
 * so they can paste it into the CRM's Bind Telegram page.
 */

interface TelegramUpdate {
  message?: {
    chat: { id: number; first_name?: string };
    text?: string;
    from?: { first_name?: string; username?: string };
  };
}

export const telegramWebhookRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

// No auth required — Telegram calls this endpoint directly
telegramWebhookRoutes.post('/webhook', async (c) => {
  const update = (await c.req.json()) as TelegramUpdate;
  const msg = update.message;

  if (!msg?.text) {
    return c.json({ ok: true }); // ignore non-text messages
  }

  const chatId = msg.chat.id.toString();
  const name = msg.from?.first_name ?? 'bạn';

  if (msg.text === '/start' || msg.text.startsWith('/start ')) {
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

    await sendTelegramMessage(chatId, reply, c.env.TELEGRAM_BOT_TOKEN);
  } else if (msg.text === '/id' || msg.text === '/chatid') {
    await sendTelegramMessage(
      chatId,
      `Chat ID của bạn: <code>${chatId}</code>`,
      c.env.TELEGRAM_BOT_TOKEN,
    );
  }

  // Always return 200 to Telegram (otherwise it retries)
  return c.json({ ok: true });
});
