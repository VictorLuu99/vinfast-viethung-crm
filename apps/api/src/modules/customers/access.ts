import { eq, and } from 'drizzle-orm';
import { leads } from '@crm/db';
import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { AppDb } from '../../lib/db.js';

/**
 * Returns RBAC scope for listing customers.
 * - super_admin / marketing: no restriction
 * - admin: restrict by branchId (via leads join)
 * - sale: restrict by assignedSaleId (via leads join)
 */
export function listScope(actor: AuthedUser): {
  scope: 'all' | 'branch' | 'sale';
  branchId?: string;
  saleId?: string;
} {
  if (actor.role === 'super_admin' || actor.role === 'marketing') {
    return { scope: 'all' };
  }
  if (actor.role === 'admin') {
    return { scope: 'branch', branchId: actor.branchId ?? undefined };
  }
  // sale
  return { scope: 'sale', saleId: actor.id };
}

/**
 * Check if actor can view a specific customer.
 * - super_admin / marketing: always yes
 * - admin: customer must have at least one lead in actor's branch
 * - sale: customer must have at least one lead assigned to actor
 */
export async function assertCanViewCustomer(
  actor: AuthedUser,
  customerId: string,
  db: AppDb,
): Promise<void> {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return;

  let rows: unknown[];
  if (actor.role === 'admin') {
    if (!actor.branchId) throw new ForbiddenError('Admin has no branch');
    rows = await db
      .select({ one: leads.id })
      .from(leads)
      .where(and(eq(leads.customerId, customerId), eq(leads.branchId, actor.branchId)))
      .limit(1);
  } else {
    // sale
    rows = await db
      .select({ one: leads.id })
      .from(leads)
      .where(and(eq(leads.customerId, customerId), eq(leads.assignedSaleId, actor.id)))
      .limit(1);
  }

  if (!rows.length) throw new ForbiddenError('Cannot access this customer');
}

/**
 * Check if actor can mutate a specific customer.
 * Same rules as view for admin; sale can only mutate own leads' customer.
 */
export async function assertCanMutateCustomer(
  actor: AuthedUser,
  customerId: string,
  db: AppDb,
): Promise<void> {
  if (actor.role === 'super_admin') return;
  // marketing is read-only
  if (actor.role === 'marketing') throw new ForbiddenError('Marketing cannot modify customers');
  await assertCanViewCustomer(actor, customerId, db);
}
