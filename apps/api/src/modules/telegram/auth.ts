import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';
import { createUsersRepo } from '../users/repo.js';

/**
 * Extended user shape used by Telegram handlers — includes displayName
 * (not present on the standard AuthedUser from JWT middleware).
 */
export type TelegramUser = AuthedUser & { displayName: string };

export async function resolveTelegramUser(
  db: AppDb,
  chatId: string,
): Promise<TelegramUser | null> {
  const repo = createUsersRepo(db);
  const user = await repo.getByTelegramChatId(chatId);
  if (!user || !user.active) return null;
  return {
    id: user.id,
    username: user.username,
    role: user.role as AuthedUser['role'],
    branchId: user.branchId,
    mustChangePassword: user.mustChangePassword,
    displayName: user.displayName,
  };
}
