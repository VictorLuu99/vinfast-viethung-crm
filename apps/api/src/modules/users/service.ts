import { newId } from '@crm/shared/utils/ulid';
import { ConflictError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import { hashPassword } from '../../lib/password.js';
import { assertCanCreateUser, assertCanManageUser } from './access.js';
import type { UsersRepo } from './repo.js';
import type { CreateUserInput } from '@crm/shared/schemas';
import type { AuthedUser } from '../../env.js';

export interface UsersServiceDeps {
  repo: UsersRepo;
}

export async function createUserService(
  deps: UsersServiceDeps,
  actor: AuthedUser,
  input: CreateUserInput,
) {
  assertCanCreateUser(actor, { role: input.role, branchId: input.branchId });

  const existing = await deps.repo.getByUsername(input.username);
  if (existing) throw new ConflictError('Username already taken');

  const now = Date.now();
  const passwordHash = await hashPassword(input.password);

  return deps.repo.create({
    id: newId(),
    username: input.username,
    passwordHash,
    mustChangePassword: true,
    fullName: input.fullName,
    displayName: input.displayName,
    role: input.role,
    branchId: input.branchId,
    telegramChatId: input.telegramChatId ?? null,
    telegramUsername: null,
    phone: input.phone ?? null,
    active: true,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateUserService(
  deps: UsersServiceDeps,
  actor: AuthedUser,
  targetId: string,
  patch: {
    fullName?: string;
    displayName?: string;
    phone?: string | null;
    role?: string;
    branchId?: string | null;
    active?: boolean;
    isShow?: boolean;
    telegramChatId?: string | null;
  },
) {
  const target = await deps.repo.getById(targetId);
  if (!target) throw new NotFoundError('User not found');
  assertCanManageUser(actor, { id: target.id, role: target.role, branchId: target.branchId });

  // Only super_admin may change a user's role or move them to another branch.
  if (actor.role !== 'super_admin') {
    if (patch.role !== undefined && patch.role !== target.role)
      throw new ForbiddenError('Chỉ super_admin được đổi vai trò');
    if (patch.branchId !== undefined && patch.branchId !== target.branchId)
      throw new ForbiddenError('Chỉ super_admin được đổi cơ sở');
  }

  await deps.repo.update(targetId, patch);
}

export async function resetPasswordService(
  deps: UsersServiceDeps,
  actor: AuthedUser,
  targetId: string,
  newPassword: string,
) {
  const target = await deps.repo.getById(targetId);
  if (!target) throw new NotFoundError('User not found');
  assertCanManageUser(actor, { id: target.id, role: target.role, branchId: target.branchId });
  const passwordHash = await hashPassword(newPassword);
  await deps.repo.update(targetId, { passwordHash, mustChangePassword: true });
}

export async function listUsersService(
  deps: UsersServiceDeps,
  filters: { role?: string; branchId?: string; active?: boolean },
) {
  return deps.repo.list(filters);
}

export async function salesWithLoadService(deps: UsersServiceDeps) {
  return deps.repo.salesWithLoad();
}
