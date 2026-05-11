import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';

/** Returns the branchId scope for read filtering. null = all branches. */
export function readScope(actor: AuthedUser): string | null {
  if (actor.role === 'super_admin') return null;
  return actor.branchId ?? null;
}

/** Throw if actor cannot create/edit a policy with the given branchId. */
export function assertCanWriteBranchScope(actor: AuthedUser, branchId: string | null): void {
  if (actor.role === 'super_admin') return;
  if (actor.role === 'admin') {
    // admin can only set branchId = own (or null is reserved for super_admin)
    if (branchId === actor.branchId) return;
    throw new ForbiddenError('Admin can only manage policies for own branch');
  }
  throw new ForbiddenError('Forbidden');
}
