import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';

export interface LeadForAccess {
  branchId: string | null;
  assignedSaleId: string | null;
}

export function canViewLead(actor: AuthedUser, lead: LeadForAccess): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing' || actor.role === 'admin')
    return true;
  // sale: only own leads
  return actor.id === lead.assignedSaleId;
}

export function canEditLeadInfo(actor: AuthedUser, lead: LeadForAccess): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return true;
  if (actor.role === 'admin') return actor.branchId === lead.branchId;
  if (actor.role === 'sale') return actor.id === lead.assignedSaleId;
  return false;
}

export function canChangeStatus(actor: AuthedUser, lead: LeadForAccess): boolean {
  if (actor.role === 'super_admin') return true;
  // Marketing có toàn quyền cập nhật lead (mọi chi nhánh), kể cả đổi trạng thái & chốt mua.
  if (actor.role === 'marketing') return true;
  if (actor.role === 'admin') return actor.branchId === lead.branchId;
  if (actor.role === 'sale') return actor.id === lead.assignedSaleId;
  return false;
}

export function canClosePurchase(actor: AuthedUser, lead: LeadForAccess): boolean {
  // Same rule as change status per spec
  return canChangeStatus(actor, lead);
}

export function canAssign(actor: AuthedUser, lead: LeadForAccess): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return true;
  if (actor.role === 'admin') return actor.branchId === lead.branchId;
  return false;
}

export function assertCanViewLead(actor: AuthedUser, lead: LeadForAccess): void {
  if (!canViewLead(actor, lead)) throw new ForbiddenError('Cannot view this lead');
}
export function assertCanEditLeadInfo(actor: AuthedUser, lead: LeadForAccess): void {
  if (!canEditLeadInfo(actor, lead)) throw new ForbiddenError('Cannot edit this lead');
}
export function assertCanChangeStatus(actor: AuthedUser, lead: LeadForAccess): void {
  if (!canChangeStatus(actor, lead)) throw new ForbiddenError('Cannot change status');
}
export function assertCanClosePurchase(actor: AuthedUser, lead: LeadForAccess): void {
  if (!canClosePurchase(actor, lead)) throw new ForbiddenError('Cannot close purchase');
}
export function assertCanAssign(actor: AuthedUser, lead: LeadForAccess): void {
  if (!canAssign(actor, lead)) throw new ForbiddenError('Cannot assign this lead');
}
