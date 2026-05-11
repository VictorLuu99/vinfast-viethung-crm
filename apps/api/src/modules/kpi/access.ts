import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';

/** Only admin and super_admin may create/update/delete KPI targets. */
export function assertCanWriteTargets(actor: AuthedUser): void {
  if (actor.role !== 'admin' && actor.role !== 'super_admin') {
    throw new ForbiddenError('Chỉ admin hoặc super_admin mới được quản lý mục tiêu KPI');
  }
}

export type ScopeFilter =
  | { kind: 'all' }
  | { kind: 'branch'; branchId: string }
  | { kind: 'sale'; saleId: string };

/**
 * Determine read scope for listing targets:
 * - super_admin → all
 * - admin → targets where (scope='branch' AND scopeId=actor.branchId) OR (scope='sale')
 *   (service further narrows to users in the branch)
 * - sale → own targets only (scope='sale' AND scopeId=actor.id)
 */
export function listScopeFilter(actor: AuthedUser): ScopeFilter {
  if (actor.role === 'super_admin') return { kind: 'all' };
  if (actor.role === 'admin') return { kind: 'branch', branchId: actor.branchId ?? '' };
  // sale (and marketing — treat as sale for read)
  return { kind: 'sale', saleId: actor.id };
}
