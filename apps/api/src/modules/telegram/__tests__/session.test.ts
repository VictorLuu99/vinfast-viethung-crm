import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createSessionRepo, SESSION_TTL_MS } from '../session.js';

describe('telegramSessions', () => {
  it('upserts and reads active session', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createSessionRepo(db);
    await repo.upsert('12345', seeds.saleCs1A.id, 'create_lead', { step: 1 });
    const s = await repo.get('12345');
    expect(s?.stateKey).toBe('create_lead');
    expect(s?.stateData.step).toBe(1);
  });

  it('returns null for expired session (lazy)', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createSessionRepo(db);
    // Manually insert expired
    await repo.upsert('12345', seeds.saleCs1A.id, 'create_lead', { step: 1 });
    await repo.touchExpiry('12345', Date.now() - 1000);
    const s = await repo.get('12345');
    expect(s).toBeNull();
  });

  it('clear() removes session', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createSessionRepo(db);
    await repo.upsert('12345', seeds.saleCs1A.id, 'add_note:X', {});
    await repo.clear('12345');
    const s = await repo.get('12345');
    expect(s).toBeNull();
  });

  it('cleanupExpired() deletes rows past expiresAt', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createSessionRepo(db);
    await repo.upsert('a', seeds.saleCs1A.id, 'x', {});
    await repo.upsert('b', seeds.saleCs1A.id, 'x', {});
    await repo.touchExpiry('a', Date.now() - 1000);
    const deleted = await repo.cleanupExpired();
    expect(deleted).toBe(1);
    expect(await repo.get('b')).not.toBeNull();
  });

  it('SESSION_TTL_MS is 30 minutes', () => {
    expect(SESSION_TTL_MS).toBe(30 * 60 * 1000);
  });
});
