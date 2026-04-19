import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';
import { resolveTelegramUser } from '../auth.js';

describe('resolveTelegramUser', () => {
  it('returns TelegramUser (with displayName) for bound active user', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createUsersRepo(db);
    await repo.update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const user = await resolveTelegramUser(db, '111');
    expect(user).not.toBeNull();
    expect(user?.id).toBe(seeds.saleCs1A.id);
    expect(user?.role).toBe('sale');
    expect(typeof user?.displayName).toBe('string');
    expect(user?.displayName.length).toBeGreaterThan(0);
  });

  it('returns null for unknown chatId', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const user = await resolveTelegramUser(db, 'doesnotexist');
    expect(user).toBeNull();
  });

  it('returns null for inactive user', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createUsersRepo(db);
    await repo.update(seeds.saleCs1A.id, { telegramChatId: '222', active: false });

    const user = await resolveTelegramUser(db, '222');
    expect(user).toBeNull();
  });
});
