import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';

/** Returns the branchId an actor is restricted to read, or null = all branches. */
export function readScope(actor: AuthedUser): string | null {
  if (actor.role === 'super_admin') return null;
  return actor.branchId ?? null;
}

/** Throws if actor cannot perform write actions (adjust/transfer) on a given branch. */
export function assertCanWriteBranch(actor: AuthedUser, branchId: string): void {
  if (actor.role === 'super_admin') return;
  if (actor.role === 'admin' && actor.branchId === branchId) return;
  throw new ForbiddenError('Cannot modify inventory in this branch');
}

export function canWrite(actor: AuthedUser): boolean {
  return actor.role === 'super_admin' || actor.role === 'admin';
}
