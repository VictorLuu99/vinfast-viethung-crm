import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { QuoteRow } from '@crm/db';

/** Read scope: which quotes user can see. */
export function canViewQuote(actor: AuthedUser, quote: QuoteRow): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return true;
  if (actor.role === 'admin') return actor.branchId === quote.branchId;
  // sale: only own
  return actor.id === quote.createdBy;
}

/** Write scope: who can transition / update / delete. */
export function canMutateQuote(actor: AuthedUser, quote: QuoteRow): boolean {
  if (actor.role === 'super_admin') return true;
  if (actor.role === 'admin') return actor.branchId === quote.branchId;
  if (actor.role === 'sale') return actor.id === quote.createdBy;
  return false;
}

export function assertCanViewQuote(actor: AuthedUser, quote: QuoteRow): void {
  if (!canViewQuote(actor, quote)) throw new ForbiddenError('Cannot view this quote');
}
export function assertCanMutateQuote(actor: AuthedUser, quote: QuoteRow): void {
  if (!canMutateQuote(actor, quote)) throw new ForbiddenError('Cannot modify this quote');
}

/** Read-list scope filter. Returns { branchId?, createdBy? } to apply in repo. */
export function listScope(actor: AuthedUser): { branchId?: string; createdBy?: string } {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return {};
  if (actor.role === 'admin') return { branchId: actor.branchId ?? undefined };
  // sale
  return { createdBy: actor.id };
}
