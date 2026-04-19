import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createUsersRepo } from '../../modules/users/repo.js';
import { createDb } from '../../lib/db.js';

describe('usersRepo.getByTelegramChatId', () => {
  it('returns user when chatId matches', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createUsersRepo(db);

    // Bind a chatId to the seeded sale
    await repo.update(seeds.saleCs1A.id, { telegramChatId: '99887766' });

    const user = await repo.getByTelegramChatId('99887766');
    expect(user?.id).toBe(seeds.saleCs1A.id);
  });

  it('returns undefined when chatId not bound', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createUsersRepo(db);

    const user = await repo.getByTelegramChatId('00000000');
    expect(user).toBeUndefined();
  });
});
