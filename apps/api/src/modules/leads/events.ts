/**
 * Stub event emitters. Sub-plan 2 will wire these to notification_log inserts.
 * For sub-plan 1 they are no-ops but retain the call sites so we don't have to
 * touch service code later.
 */

import type { AppDb } from '../../lib/db.js';
import type { LeadRow } from '@crm/db';

export interface LeadEventContext {
  db: AppDb;
  actorId: string;
}

export async function emitLeadAssigned(
  _ctx: LeadEventContext,
  _lead: LeadRow,
  _assignedToUserId: string,
): Promise<void> {
  // TODO(sub-plan 2): insert notification_log { type: 'lead_assigned' }
}

export async function emitLeadPurchased(_ctx: LeadEventContext, _lead: LeadRow): Promise<void> {
  // TODO(sub-plan 2): insert purchase celebration notifications
}

export async function emitLeadMerged(
  _ctx: LeadEventContext,
  _primaryLead: LeadRow,
  _mergedLeadIds: string[],
): Promise<void> {
  // TODO(sub-plan 2): optional notification
}
