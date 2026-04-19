export interface TelegramInlineKeyboard {
  inline_keyboard: Array<Array<{ text: string; callback_data?: string; url?: string }>>;
}

export interface SendOptions {
  messageThreadId?: number | null;
  replyMarkup?: TelegramInlineKeyboard;
}

export interface TelegramResult {
  ok: boolean;
  error?: string;
}

/**
 * Send a text message via Telegram Bot API.
 * Uses HTML parse_mode for basic formatting (<b>, <i>, <code>).
 *
 * The 4th argument accepts either a legacy `messageThreadId` (number | null)
 * or a `SendOptions` object — both forms are supported for backward compat.
 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
  botToken: string,
  optionsOrThreadId?: SendOptions | number | null,
): Promise<TelegramResult> {
  // Backward compat: allow passing messageThreadId directly as 4th positional arg
  const options: SendOptions =
    optionsOrThreadId == null || typeof optionsOrThreadId === 'number'
      ? { messageThreadId: optionsOrThreadId as number | null | undefined }
      : optionsOrThreadId;

  try {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    };
    if (options.messageThreadId != null) {
      payload.message_thread_id = options.messageThreadId;
    }
    if (options.replyMarkup) {
      payload.reply_markup = options.replyMarkup;
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const resBody = (await res.json()) as { ok: boolean; description?: string };
    if (!resBody.ok) {
      return { ok: false, error: resBody.description ?? 'Unknown Telegram error' };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' };
  }
}

export async function answerCallbackQuery(
  callbackQueryId: string,
  botToken: string,
  text?: string,
): Promise<TelegramResult> {
  try {
    const url = `https://api.telegram.org/bot${botToken}/answerCallbackQuery`;
    const payload: Record<string, unknown> = { callback_query_id: callbackQueryId };
    if (text) payload.text = text;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const resBody = (await res.json()) as { ok: boolean; description?: string };
    if (!resBody.ok) return { ok: false, error: resBody.description ?? 'Unknown error' };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' };
  }
}
