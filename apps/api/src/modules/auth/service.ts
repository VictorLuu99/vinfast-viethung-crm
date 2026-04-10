import { UnauthorizedError, BadRequestError } from '../../lib/errors.js';
import { hashPassword, verifyPassword } from '../../lib/password.js';
import { signJwt } from '../../lib/jwt.js';
import type { AuthRepo } from './repo.js';
import type { LoginInput, ChangePasswordInput } from '@crm/shared/schemas';

export const JWT_EXPIRES_SECONDS = 7 * 24 * 60 * 60; // 7 days

export interface AuthServiceDeps {
  repo: AuthRepo;
  jwtSecret: string;
}

export interface LoginResult {
  token: string;
  user: {
    id: string;
    username: string;
    role: string;
    branchId: string | null;
    mustChangePassword: boolean;
    fullName: string;
    displayName: string;
  };
}

export async function loginService(deps: AuthServiceDeps, input: LoginInput): Promise<LoginResult> {
  const row = await deps.repo.findByUsername(input.username);
  if (!row || !row.active) throw new UnauthorizedError('Invalid username or password');

  const ok = await verifyPassword(input.password, row.passwordHash);
  if (!ok) throw new UnauthorizedError('Invalid username or password');

  const token = await signJwt(
    {
      sub: row.id,
      role: row.role,
      branchId: row.branchId,
      mustChangePassword: row.mustChangePassword,
    },
    deps.jwtSecret,
    JWT_EXPIRES_SECONDS,
  );

  return {
    token,
    user: {
      id: row.id,
      username: row.username,
      role: row.role,
      branchId: row.branchId,
      mustChangePassword: row.mustChangePassword,
      fullName: row.fullName,
      displayName: row.displayName,
    },
  };
}

export async function changePasswordService(
  deps: AuthServiceDeps,
  userId: string,
  input: ChangePasswordInput,
): Promise<void> {
  const row = await deps.repo.findById(userId);
  if (!row) throw new UnauthorizedError();
  const ok = await verifyPassword(input.oldPassword, row.passwordHash);
  if (!ok) throw new BadRequestError('Old password is incorrect');
  if (input.oldPassword === input.newPassword) {
    throw new BadRequestError('New password must be different from old password');
  }
  const newHash = await hashPassword(input.newPassword);
  await deps.repo.updatePassword(userId, newHash);
}
