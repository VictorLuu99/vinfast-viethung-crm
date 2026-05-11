import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { OrderRow } from '@crm/db';

/** Read scope: which orders user can see. */
export function canViewOrder(actor: AuthedUser, order: OrderRow): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return true;
  if (actor.role === 'admin') return actor.branchId === order.branchId;
  // sale: only own (created by them)
  return actor.id === order.createdBy;
}

/** Write scope: who can transition / update. Marketing is read-only. */
export function canMutateOrder(actor: AuthedUser, order: OrderRow): boolean {
  if (actor.role === 'super_admin') return true;
  if (actor.role === 'admin') return actor.branchId === order.branchId;
  if (actor.role === 'sale') return actor.id === order.createdBy;
  return false;
}

export function assertCanViewOrder(actor: AuthedUser, order: OrderRow): void {
  if (!canViewOrder(actor, order)) throw new ForbiddenError('Cannot view this order');
}

export function assertCanMutateOrder(actor: AuthedUser, order: OrderRow): void {
  if (!canMutateOrder(actor, order)) throw new ForbiddenError('Cannot modify this order');
}

/** Read-list scope filter. Returns { branchId?, createdBy? } to apply in repo. */
export function listScope(actor: AuthedUser): { branchId?: string; createdBy?: string } {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return {};
  if (actor.role === 'admin') return { branchId: actor.branchId ?? undefined };
  // sale
  return { createdBy: actor.id };
}
