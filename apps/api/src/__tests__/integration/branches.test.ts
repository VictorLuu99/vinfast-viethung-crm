import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('branches', () => {
  it('GET /branches returns seeded 6 branches for any authed user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/branches');
    expect(res.status).toBe(200);
    const body = (await res.json()) as { branches: unknown[] };
    expect(body.branches).toHaveLength(6);
  });

  it('POST /branches as sale is forbidden', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/branches', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'CS7', name: 'New branch' }),
    });
    expect(res.status).toBe(403);
  });

  it('POST /branches as super_admin creates a branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/branches', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code: 'CS7', name: 'New branch' }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { branch: { code: string } };
    expect(body.branch.code).toBe('CS7');
  });
});
