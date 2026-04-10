import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';

describe('GET /api/v1/health', () => {
  it('returns ok:true', async () => {
    const { app, env } = await setupTestApp();
    const res = await app.fetch(new Request('http://test.local/api/v1/health'), env as any);
    expect(res.status).toBe(200);
    const body = await res.json() as { ok: boolean; ts: number };
    expect(body.ok).toBe(true);
    expect(typeof body.ts).toBe('number');
  });
});
