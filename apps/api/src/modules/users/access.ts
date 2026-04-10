import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';

interface TargetUser {
  id: string;
  role: string;
  branchId: string | null;
}

/**
 * Who may CREATE a user of a given (role, branchId)?
 * - super_admin: anyone
 * - admin: only sale users within their own branch
 * - marketing, sale: never
 */
export function assertCanCreateUser(
  actor: AuthedUser,
  target: { role: string; branchId: string | null },
): void {
  if (actor.role === 'super_admin') return;
  if (actor.role === 'admin') {
    if (target.role !== 'sale') throw new ForbiddenError('Admin can only create sale users');
    if (target.branchId !== actor.branchId)
      throw new ForbiddenError('Admin can only create users in own branch');
    return;
  }
  throw new ForbiddenError('Not allowed to create users');
}

/**
 * Who may EDIT / RESET PASSWORD / DEACTIVATE a given target user?
 */
export function assertCanManageUser(actor: AuthedUser, target: TargetUser): void {
  if (actor.role === 'super_admin') return;
  if (actor.role === 'admin') {
    if (target.role !== 'sale')
      throw new ForbiddenError('Admin can only manage sale users');
    if (target.branchId !== actor.branchId)
      throw new ForbiddenError('Admin can only manage users in own branch');
    return;
  }
  throw new ForbiddenError('Not allowed to manage users');
}
