import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { TaskRow } from '@crm/db';

/** Read scope: which tasks a user can see. */
export function canViewTask(actor: AuthedUser, task: TaskRow): boolean {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return true;
  if (actor.role === 'admin') return actor.branchId === task.branchId;
  // sale: only own (assigned to them or created by them)
  return actor.id === task.assignedTo || actor.id === task.createdBy;
}

/** Write scope: who can mutate (update, delete). Marketing is read-only. */
export function canMutateTask(actor: AuthedUser, task: TaskRow): boolean {
  if (actor.role === 'super_admin') return true;
  if (actor.role === 'admin') return actor.branchId === task.branchId;
  if (actor.role === 'sale') return actor.id === task.createdBy;
  // marketing: read-only
  return false;
}

/** Transition scope: done/cancel — assignee or admin. */
export function canTransitionTaskStatus(actor: AuthedUser, task: TaskRow): boolean {
  if (actor.role === 'super_admin') return true;
  if (actor.role === 'admin') return actor.branchId === task.branchId;
  if (actor.role === 'sale') return actor.id === task.assignedTo;
  return false;
}

export function assertCanViewTask(actor: AuthedUser, task: TaskRow): void {
  if (!canViewTask(actor, task)) throw new ForbiddenError('Cannot view this task');
}

export function assertCanMutateTask(actor: AuthedUser, task: TaskRow): void {
  if (!canMutateTask(actor, task)) throw new ForbiddenError('Cannot modify this task');
}

export function assertCanTransitionTask(actor: AuthedUser, task: TaskRow): void {
  if (!canTransitionTaskStatus(actor, task)) throw new ForbiddenError('Cannot change status of this task');
}

/** Read-list scope filter. Returns scope constraints for repo. */
export function listScope(actor: AuthedUser): { branchId?: string; assignedTo?: string } {
  if (actor.role === 'super_admin' || actor.role === 'marketing') return {};
  if (actor.role === 'admin') return { branchId: actor.branchId ?? undefined };
  // sale: only own
  return { assignedTo: actor.id };
}
