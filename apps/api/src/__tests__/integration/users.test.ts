import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('users', () => {
  it('super_admin creates a marketing user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'mkt.new',
        password: 'ValidPass123',
        fullName: 'MKT New',
        displayName: 'MKT New',
        role: 'marketing',
        branchId: null,
        telegramChatId: '123456789',
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { user: { mustChangePassword: boolean } };
    expect(body.user.mustChangePassword).toBe(true);
  });

  it('admin cs1 can create a sale user in cs1', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'sale.new.cs1',
        password: 'ValidPass123',
        fullName: 'Sale New',
        displayName: 'Sale New - CS1',
        role: 'sale',
        branchId: 'cs1',
        telegramChatId: '123456789',
      }),
    });
    expect(res.status).toBe(201);
  });

  it('admin cs1 cannot create a sale in cs2', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'sale.new.cs2',
        password: 'ValidPass123',
        fullName: 'Sale New',
        displayName: 'Sale New - CS2',
        role: 'sale',
        branchId: 'cs2',
        telegramChatId: '123456789',
      }),
    });
    expect(res.status).toBe(403);
  });

  it('admin cs1 cannot create a marketing user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'mkt.sneaky',
        password: 'ValidPass123',
        fullName: 'Sneaky',
        displayName: 'Sneaky',
        role: 'marketing',
        branchId: null,
        telegramChatId: '123456789',
      }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects duplicate username', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'linh.cs1', // already seeded
        password: 'ValidPass123',
        fullName: 'Dup',
        displayName: 'Dup',
        role: 'sale',
        branchId: 'cs1',
        telegramChatId: '123456789',
      }),
    });
    expect(res.status).toBe(409);
  });

  it('GET /users/sales-with-load returns all active sales with counts', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/users/sales-with-load',
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      sales: Array<{ id: string; activeLeadCount: number }>;
    };
    expect(body.sales.length).toBeGreaterThanOrEqual(3);
    const linh = body.sales.find((s) => s.id === seeds.saleCs1A.id);
    expect(linh).toBeDefined();
    expect(linh!.activeLeadCount).toBe(1); // seeded lead
  });

  it('super_admin can edit a user (name + role), username unchanged', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(
      app,
      env,
      seeds.superAdmin.id,
      `/api/v1/users/${seeds.saleCs1A.id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fullName: 'Đổi Tên', role: 'marketing', branchId: null }),
      },
    );
    expect(res.status).toBe(200);
  });

  it('admin can edit own sale name but cannot change their role', async () => {
    const { app, env, seeds } = await setupTestApp();
    const okRes = await authedFetch(
      app,
      env,
      seeds.adminCs1.id,
      `/api/v1/users/${seeds.saleCs1A.id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ fullName: 'Tên Mới' }),
      },
    );
    expect(okRes.status).toBe(200);

    const roleRes = await authedFetch(
      app,
      env,
      seeds.adminCs1.id,
      `/api/v1/users/${seeds.saleCs1A.id}`,
      {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ role: 'marketing', branchId: null }),
      },
    );
    expect(roleRes.status).toBe(403);
  });

  it('sale cannot create users', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/users', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        username: 'hack',
        password: 'ValidPass123',
        fullName: 'hack',
        displayName: 'hack',
        role: 'sale',
        branchId: 'cs1',
      }),
    });
    expect(res.status).toBe(403);
  });
});
