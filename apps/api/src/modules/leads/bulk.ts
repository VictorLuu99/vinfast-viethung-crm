import { newId } from '@crm/shared/utils/ulid';
import { normalizePhone } from '@crm/shared/utils/phone';
import { eq } from 'drizzle-orm';
import { users } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';
import { createLeadsRepo } from './repo.js';
import { createCustomersRepo } from '../customers/repo.js';

export interface ImportRow {
  phone: string;
  fullName?: string | null;
  area?: string | null;
  sourceId?: string | null;
  priority?: string | null;
  adminNote?: string | null;
  saleNote?: string | null;
  assignToSaleId?: string | null;
}

export interface ImportResult {
  total: number;
  created: number;
  skipped: number;
  errors: Array<{ row: number; phone: string; error: string }>;
}

export async function bulkImportLeads(
  db: AppDb,
  actor: AuthedUser,
  rows: ImportRow[],
): Promise<ImportResult> {
  const leadsRepo = createLeadsRepo(db);
  const customersRepo = createCustomersRepo(db);

  const result: ImportResult = { total: rows.length, created: 0, skipped: 0, errors: [] };

  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    try {
      // Validate phone
      if (!row.phone || row.phone.trim() === '') {
        result.errors.push({ row: i + 1, phone: row.phone ?? '', error: 'SDT trống' });
        result.skipped++;
        continue;
      }

      let phone: string;
      try {
        phone = normalizePhone(row.phone.trim());
      } catch (e) {
        result.errors.push({ row: i + 1, phone: row.phone, error: `SDT không hợp lệ: ${(e as Error).message}` });
        result.skipped++;
        continue;
      }

      const now = Date.now();

      // Determine assignment
      let assignToSaleId = row.assignToSaleId ?? null;
      let branchId: string | null = null;
      if (actor.role === 'sale') {
        assignToSaleId = actor.id;
        branchId = actor.branchId;
      } else if (assignToSaleId) {
        // Look up sale's branch
        const sale = await db.query.users.findFirst({ where: eq(users.id, assignToSaleId) });
        branchId = sale?.branchId ?? null;
      }

      if (!assignToSaleId) {
        result.errors.push({ row: i + 1, phone, error: 'Thiếu Sale phụ trách' });
        result.skipped++;
        continue;
      }

      // Upsert customer
      const customerId = newId();
      const { customer } = await customersRepo.upsertByPhone(
        phone,
        {
          fullName: row.fullName?.trim() || null,
          area: row.area?.trim() || null,
          notes: null,
          firstSeenAt: now,
          lastSeenAt: now,
          totalLeads: 0,
          hasPurchased: false,
          createdAt: now,
          updatedAt: now,
        },
        customerId,
      );

      // Insert lead
      const leadId = newId();
      await leadsRepo.insertLead({
        id: leadId,
        customerId: customer.id,
        branchId,
        assignedSaleId: assignToSaleId,
        sourceId: row.sourceId || null,
        status: 'uncontacted',
        priority: (row.priority as 'hot' | 'warm' | 'cold') || 'warm',
        receivedAt: now,
        assignedAt: assignToSaleId ? now : null,
        acceptedAt: null,
        lastStatusAt: now,
        saleNote: row.saleNote?.trim() || null,
        adminNote: row.adminNote?.trim() || null,
        closedAt: null,
        createdBy: actor.id,
        createdAt: now,
        updatedAt: now,
      });

      await customersRepo.incrementLeadCount(customer.id);

      // Activity
      await leadsRepo.insertActivity({
        id: newId(),
        leadId,
        userId: actor.id,
        type: 'created',
        content: 'Imported from file',
      });

      result.created++;
    } catch (e) {
      result.errors.push({ row: i + 1, phone: row.phone ?? '', error: (e as Error).message });
      result.skipped++;
    }
  }

  return result;
}
