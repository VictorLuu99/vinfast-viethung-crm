import { newId } from '@crm/shared/utils/ulid';
import { normalizePhone } from '@crm/shared/utils/phone';
import { eq } from 'drizzle-orm';
import { users } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';
import { createLeadsRepo } from './repo.js';
import { createCustomersRepo } from '../customers/repo.js';
import { deriveLeadTimestamps } from './leadTimestamps.js';

export interface ImportRow {
  phone: string;
  fullName?: string | null;
  area?: string | null;
  sourceId?: string | null;
  priority?: string | null;
  adminNote?: string | null;
  saleNote?: string | null;
  assignToSaleId?: string | null;
  /** Optional initial status (for historical rows). Defaults to 'uncontacted'. */
  status?: string | null;
  /** Optional received-at timestamp in ms epoch (cột "NGÀY NHẬN"). Defaults to now. */
  receivedAt?: number | null;
  /** Người MKT/điều phối (cột "PHÂN CÔNG"). */
  coordinatorName?: string | null;
  /** Xe quan tâm dạng free-text không khớp danh mục (cột "XE QUAN TÂM"). */
  vehicleNote?: string | null;
  /** Vehicle models matched against the catalog → lead_vehicle_interests. */
  vehicleModelIds?: string[] | null;
  /** MKT phụ trách (FK user role=marketing). */
  assignedMktId?: string | null;
  /** Ca tiếp nhận: 'day' | 'night'. Mặc định 'day'. */
  shift?: 'day' | 'night' | null;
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
        result.errors.push({
          row: i + 1,
          phone: row.phone,
          error: `SDT không hợp lệ: ${(e as Error).message}`,
        });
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

      // MKT phụ trách — best-effort: keep only when it's an active marketing user, else drop silently
      // (consistent with lenient name→id matching used by the importer).
      let assignedMktId: string | null = row.assignedMktId ?? null;
      if (assignedMktId) {
        const mkt = await db.query.users.findFirst({ where: eq(users.id, assignedMktId) });
        if (!mkt || mkt.role !== 'marketing' || !mkt.active) assignedMktId = null;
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

      // Insert lead — status/receivedAt may carry historical values from the sheet.
      const status = row.status || 'uncontacted';
      const ts = deriveLeadTimestamps({
        status,
        receivedAt: row.receivedAt ?? null,
        assigned: !!assignToSaleId,
        now,
      });
      const leadId = newId();
      await leadsRepo.insertLead({
        id: leadId,
        customerId: customer.id,
        branchId,
        assignedSaleId: assignToSaleId,
        assignedMktId,
        sourceId: row.sourceId || null,
        status,
        priority: (row.priority as 'hot' | 'warm' | 'cold') || 'warm',
        shift: row.shift || 'day',
        receivedAt: ts.receivedAt,
        assignedAt: ts.assignedAt,
        acceptedAt: ts.acceptedAt,
        lastStatusAt: ts.lastStatusAt,
        saleNote: row.saleNote?.trim() || null,
        adminNote: row.adminNote?.trim() || null,
        coordinatorName: row.coordinatorName?.trim() || null,
        vehicleNote: row.vehicleNote?.trim() || null,
        closedAt: ts.closedAt,
        createdBy: actor.id,
        createdAt: now,
        updatedAt: now,
      });

      if (row.vehicleModelIds && row.vehicleModelIds.length > 0) {
        await leadsRepo.insertVehicleInterests(leadId, row.vehicleModelIds);
      }

      // A historical "Đã mua" row has no price/payment data in the sheet, so we can't
      // synthesize a purchases record — but we must keep customers.hasPurchased consistent
      // with the lead status, otherwise the customer flag and lead status disagree.
      if (status === 'purchased') {
        await customersRepo.markPurchased(customer.id);
      }

      await customersRepo.incrementLeadCount(customer.id);

      // Activity
      await leadsRepo.insertActivity({
        id: newId(),
        leadId,
        userId: actor.id,
        type: 'created',
        content: 'Imported from file',
      });

      if (assignedMktId) {
        await leadsRepo.insertActivity({
          id: newId(),
          leadId,
          userId: actor.id,
          type: 'mkt_assigned',
          toValue: JSON.stringify({ mktId: assignedMktId }),
        });
      }

      result.created++;
    } catch (e) {
      result.errors.push({ row: i + 1, phone: row.phone ?? '', error: (e as Error).message });
      result.skipped++;
    }
  }

  return result;
}
