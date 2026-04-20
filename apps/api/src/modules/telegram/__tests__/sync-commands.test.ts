import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { env as workerEnv } from 'cloudflare:test';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';

describe('POST /api/v1/telegram/sync-commands', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    // The cloudflare:test env is a process-wide singleton — clean up our mutation
    // so unrelated webhook tests run without TELEGRAM_WEBHOOK_SECRET set.
    delete (workerEnv as unknown as Record<string, unknown>).TELEGRAM_WEBHOOK_SECRET;
  });

  it('rejects request with wrong secret', async () => {
    const { app, env } = await setupTestApp();
    (env as unknown as Record<string, unknown>).TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
    const res = await app.fetch(
      new Request('http://test.local/api/v1/telegram/sync-commands', {
        method: 'POST',
        headers: { 'X-Telegram-Bot-Api-Secret-Token': 'wrong' },
      }),
      env as never,
    );
    expect(res.status).toBe(403);
  });

  it('calls Telegram setMyCommands twice (default + vi) with correct secret', async () => {
    const { app, env } = await setupTestApp();
    (env as unknown as Record<string, unknown>).TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
    const fetchSpy = vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ ok: true }), { status: 200 })),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const res = await app.fetch(
      new Request('http://test.local/api/v1/telegram/sync-commands', {
        method: 'POST',
        headers: { 'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret' },
      }),
      env as never,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; registered: Array<{ command: string }> };
    expect(body.ok).toBe(true);
    expect(body.registered.map((c) => c.command)).toEqual([
      'menu',
      'mylead',
      'newlead',
      'report',
      'cancel',
      'help',
    ]);

    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const firstCall = JSON.parse(fetchSpy.mock.calls[0]![1].body);
    const secondCall = JSON.parse(fetchSpy.mock.calls[1]![1].body);
    expect(firstCall.language_code).toBeUndefined();
    expect(secondCall.language_code).toBe('vi');
  });

  it('returns 502 when Telegram setMyCommands fails', async () => {
    const { app, env } = await setupTestApp();
    (env as unknown as Record<string, unknown>).TELEGRAM_WEBHOOK_SECRET = 'test-webhook-secret';
    const fetchSpy = vi.fn().mockImplementation(() =>
      Promise.resolve(new Response(JSON.stringify({ ok: false, description: 'bad token' }), { status: 401 })),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const res = await app.fetch(
      new Request('http://test.local/api/v1/telegram/sync-commands', {
        method: 'POST',
        headers: { 'X-Telegram-Bot-Api-Secret-Token': 'test-webhook-secret' },
      }),
      env as never,
    );
    expect(res.status).toBe(502);
  });
});
