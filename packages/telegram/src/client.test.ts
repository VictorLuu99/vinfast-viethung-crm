import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sendTelegramMessage } from './client.js';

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
});
