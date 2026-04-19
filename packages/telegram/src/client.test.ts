import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sendTelegramMessage, answerCallbackQuery } from './client.js';

const mockFetch = vi.fn();

describe('sendTelegramMessage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
  });


  it('sends message and returns success', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    });
    const result = await sendTelegramMessage('123', 'hello', 'bot-token');
    expect(result.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.telegram.org/botbot-token/sendMessage',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: '123', text: 'hello', parse_mode: 'HTML' }),
      }),
    );
  });

  it('returns error when Telegram API responds with ok:false', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: false, description: 'Bad Request: chat not found' }),
    });
    const result = await sendTelegramMessage('999', 'hello', 'bot-token');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('chat not found');
  });

  it('returns error on network failure', async () => {
    mockFetch.mockRejectedValue(new Error('Network timeout'));
    const result = await sendTelegramMessage('123', 'hello', 'bot-token');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Network timeout');
  });

  it('includes reply_markup when keyboard provided', async () => {
    mockFetch.mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const keyboard = {
      inline_keyboard: [[{ text: '✅ OK', callback_data: 'ok' }]],
    };
    await sendTelegramMessage('123', 'hi', 'token', { replyMarkup: keyboard });

    const call = vi.mocked(globalThis.fetch).mock.calls[0]!;
    const body = JSON.parse(call[1]!.body as string);
    expect(body.reply_markup).toEqual(keyboard);
  });
});

describe('answerCallbackQuery', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); });

  it('POSTs to answerCallbackQuery with callback_query_id', async () => {
    vi.mocked(globalThis.fetch).mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    await answerCallbackQuery('cbq_123', 'tok', 'Đã nhận');
    const [url, init] = vi.mocked(globalThis.fetch).mock.calls[0]!;
    expect(url).toContain('/bot tok/answerCallbackQuery'.replace(' ', ''));
    const body = JSON.parse(init!.body as string);
    expect(body.callback_query_id).toBe('cbq_123');
    expect(body.text).toBe('Đã nhận');
  });
});
