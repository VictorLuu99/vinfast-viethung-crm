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
): Promise<TelegramResult> {
  try {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
      }),
    });
    const body = (await res.json()) as { ok: boolean; description?: string };
    if (!body.ok) {
      return { ok: false, error: body.description ?? 'Unknown Telegram error' };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' };
  }
}
