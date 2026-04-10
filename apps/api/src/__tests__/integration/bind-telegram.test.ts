import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('POST /api/v1/auth/bind-telegram', () => {
  it('binds telegram chat id for the current user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/bind-telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chatId: '12345678' }),
    });
    expect(res.status).toBe(200);

    // Verify via /me
    const meRes = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/me');
    const body = (await meRes.json()) as { user: { telegramChatId: string } };
    expect(body.user.telegramChatId).toBe('12345678');
  });

  it('rejects empty chatId', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/bind-telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chatId: '' }),
    });
    expect(res.status).toBe(400);
  });

  it('requires authentication', async () => {
    const { app, env } = await setupTestApp();
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/bind-telegram', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ chatId: '12345678' }),
      }),
      env as any,
    );
    expect(res.status).toBe(401);
  });
});
