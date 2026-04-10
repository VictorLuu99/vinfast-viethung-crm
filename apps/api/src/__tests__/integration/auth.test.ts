import { describe, it, expect, beforeAll } from 'vitest';
import { setupTestApp, authedFetch, TEST_PASSWORD } from '../helpers/testApp.js';
import type { TestSeedResult } from '@crm/db/seeds/test';

describe('POST /api/v1/auth/login', () => {
  let app: Awaited<ReturnType<typeof setupTestApp>>['app'];
  let env: Awaited<ReturnType<typeof setupTestApp>>['env'];
  let seeds: TestSeedResult;

  beforeAll(async () => {
    const s = await setupTestApp();
    app = s.app;
    env = s.env;
    seeds = s.seeds;
  });

  it('returns user and sets auth cookie on valid credentials', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: seeds.marketing.username, password: TEST_PASSWORD }),
      }),
      env as any,
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { username: string; role: string; mustChangePassword: boolean } };
    expect(body.user.username).toBe(seeds.marketing.username);
    expect(body.user.role).toBe('marketing');
    expect(body.user.mustChangePassword).toBe(false);
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toMatch(/^auth=.+/);
    expect(setCookie).toMatch(/HttpOnly/);
    expect(setCookie).toMatch(/SameSite=Strict/);
  });

  it('rejects invalid password with 401', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: seeds.marketing.username, password: 'wrong' }),
      }),
      env as any,
    );
    expect(res.status).toBe(401);
  });

  it('rejects unknown username with 401', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'nobody', password: 'whatever' }),
      }),
      env as any,
    );
    expect(res.status).toBe(401);
  });

  it('rejects invalid input shape with 400', async () => {
    const res = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: '', password: '' }),
      }),
      env as any,
    );
    expect(res.status).toBe(400);
  });
});

describe('GET /api/v1/auth/me', () => {
  it('returns current user when cookie is valid', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/me');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { user: { username: string; role: string; branchId: string } };
    expect(body.user.username).toBe('linh.cs1');
    expect(body.user.role).toBe('sale');
    expect(body.user.branchId).toBe('cs1');
  });

  it('returns 401 without cookie', async () => {
    const { app, env } = await setupTestApp();
    const res = await app.fetch(new Request('http://test.local/api/v1/auth/me'), env as any);
    expect(res.status).toBe(401);
  });
});

describe('POST /api/v1/auth/change-password', () => {
  it('rejects if old password wrong', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ oldPassword: 'wrong', newPassword: 'NewPass123' }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects if new equals old', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ oldPassword: TEST_PASSWORD, newPassword: TEST_PASSWORD }),
    });
    expect(res.status).toBe(400);
  });

  it('changes password and clears mustChangePassword', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/change-password', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ oldPassword: TEST_PASSWORD, newPassword: 'Brand-NewPass123' }),
    });
    expect(res.status).toBe(200);

    // Verify login with new password works
    const loginRes = await app.fetch(
      new Request('http://test.local/api/v1/auth/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ username: 'linh.cs1', password: 'Brand-NewPass123' }),
      }),
      env as any,
    );
    expect(loginRes.status).toBe(200);
    const body = (await loginRes.json()) as { user: { mustChangePassword: boolean } };
    expect(body.user.mustChangePassword).toBe(false);
  });
});
