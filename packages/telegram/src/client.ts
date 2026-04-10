export interface TelegramResult {
  ok: boolean;
  error?: string;
}

/**
 * Send a text message via Telegram Bot API.
 * Uses HTML parse_mode for basic formatting (<b>, <i>, <code>).
 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
  botToken: string,
  /** Telegram Forum topic thread ID. When set, message is sent to a specific topic. Omit for General/DM. */
  messageThreadId?: number | null,
): Promise<TelegramResult> {
  try {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    };
    if (messageThreadId != null) {
      payload.message_thread_id = messageThreadId;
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
