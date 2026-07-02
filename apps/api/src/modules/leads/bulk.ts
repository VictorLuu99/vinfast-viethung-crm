import { newId } from '@crm/shared/utils/ulid';
import { normalizePhone } from '@crm/shared/utils/phone';
import { eq, inArray, sql } from 'drizzle-orm';
import type { BatchItem } from 'drizzle-orm/batch';
import { users, customers, leads, leadVehicleInterests, leadActivities } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';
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

type SqliteBatch = BatchItem<'sqlite'>;

/** One import row compiled into its DB statements (customer + lead + activities). */
interface RowGroup {
  index: number;
  phone: string;
  stmts: SqliteBatch[];
}

/** D1 caps bound parameters at 100 per statement — keep IN() lists safely below. */
const IN_CHUNK = 90;
/** Statements per db.batch call. Each batch = 1 D1 round trip, run as a transaction. */
const BATCH_STMTS = 40;

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * Bulk-import leads with a bounded number of D1 calls.
 *
 * The previous implementation ran ~12 sequential D1 queries per row, so a 40-row
 * request cost ~480 subrequests and minutes of wall-clock on slow D1 round trips —
 * large imports died at the transport layer ("Failed to fetch") before any JSON
 * error could be returned. This version prefetches users/customers with IN()
 * queries and writes every row through db.batch (~6 D1 calls per 40 rows).
 *
 * Per-row failures never fail the request: each bad row is skipped and reported in
 * `errors` with a specific reason (thiếu SĐT / SĐT không hợp lệ / SĐT trùng trong
 * file / SĐT đã có lead / thiếu Sale). Duplicate phones are skipped, which also
 * makes re-importing the same file safe (already-imported rows just skip).
 */
export async function bulkImportLeads(
  db: AppDb,
  actor: AuthedUser,
  rows: ImportRow[],
): Promise<ImportResult> {
  const result: ImportResult = { total: rows.length, created: 0, skipped: 0, errors: [] };
  const now = Date.now();

  const fail = (index: number, phone: string, error: string) => {
    result.errors.push({ row: index + 1, phone, error });
    result.skipped++;
  };

  // ---- Phase 1: validate phone/sale, dedupe phones within the payload ----
  interface Candidate {
    i: number;
    row: ImportRow;
    phone: string;
    saleId: string;
  }
  const candidates: Candidate[] = [];
  const firstRowByPhone = new Map<string, number>();
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!;
    if (!row.phone || row.phone.trim() === '') {
      fail(i, row.phone ?? '', 'Thiếu SĐT');
      continue;
    }
    let phone: string;
    try {
      phone = normalizePhone(row.phone.trim());
    } catch (e) {
      fail(i, row.phone, `SĐT không hợp lệ: ${(e as Error).message}`);
      continue;
    }
    const firstRow = firstRowByPhone.get(phone);
    if (firstRow !== undefined) {
      fail(i, row.phone, `SĐT trùng với dòng ${firstRow + 1} trong file`);
      continue;
    }
    firstRowByPhone.set(phone, i);

    // Historical sheets sometimes carry flipped day/month (e.g. 12/07 read as 07/12) —
    // a received date in the future is always wrong, so skip the row instead of storing it.
    if (row.receivedAt != null && row.receivedAt > now) {
      fail(i, phone, 'Ngày nhận ở tương lai (> hôm nay) — kiểm tra lại định dạng ngày');
      continue;
    }

    const saleId = actor.role === 'sale' ? actor.id : (row.assignToSaleId ?? null);
    if (!saleId) {
      fail(i, phone, 'Thiếu Sale phụ trách');
      continue;
    }
    candidates.push({ i, row, phone, saleId });
  }
  if (candidates.length === 0) return result;

  // ---- Phase 2: prefetch referenced users (sales + MKT) in a few IN() queries ----
  const userIds = new Set<string>();
  for (const c of candidates) {
    userIds.add(c.saleId);
    if (c.row.assignedMktId) userIds.add(c.row.assignedMktId);
  }
  const userById = new Map<string, typeof users.$inferSelect>();
  for (const ids of chunks([...userIds], IN_CHUNK)) {
    const found = await db.select().from(users).where(inArray(users.id, ids));
    for (const u of found) userById.set(u.id, u);
  }

  // ---- Phase 3: prefetch existing customers by phone ----
  const customerByPhone = new Map<string, typeof customers.$inferSelect>();
  for (const phones of chunks(candidates.map((c) => c.phone), IN_CHUNK)) {
    const found = await db.select().from(customers).where(inArray(customers.phone, phones));
    for (const cu of found) customerByPhone.set(cu.phone, cu);
  }

  // ---- Phase 4: compile each row into its statements ----
  const groups: RowGroup[] = [];
  for (const { i, row, phone, saleId } of candidates) {
    if (actor.role !== 'sale' && !userById.has(saleId)) {
      fail(i, phone, 'Sale không tồn tại');
      continue;
    }
    const existing = customerByPhone.get(phone);
    if (existing && existing.totalLeads > 0) {
      fail(i, phone, 'SĐT trùng — khách hàng đã có lead trong hệ thống');
      continue;
    }

    const branchId =
      actor.role === 'sale' ? actor.branchId : (userById.get(saleId)?.branchId ?? null);

    // MKT phụ trách — best-effort: keep only when it's an active marketing user, else drop
    // silently (consistent with lenient name→id matching used by the importer).
    let assignedMktId: string | null = row.assignedMktId ?? null;
    if (assignedMktId) {
      const mkt = userById.get(assignedMktId);
      if (!mkt || mkt.role !== 'marketing' || !mkt.active) assignedMktId = null;
    }

    // Lead status/receivedAt may carry historical values from the sheet.
    const status = row.status || 'uncontacted';
    const purchased = status === 'purchased';
    const ts = deriveLeadTimestamps({
      status,
      receivedAt: row.receivedAt ?? null,
      assigned: true,
      now,
    });

    const customerId = existing ? existing.id : newId();
    const leadId = newId();
    const stmts: SqliteBatch[] = [];

    if (existing) {
      // A historical "Đã mua" row has no price/payment data, so no purchases record —
      // but customers.hasPurchased must stay consistent with the lead status.
      stmts.push(
        db
          .update(customers)
          .set({
            lastSeenAt: now,
            updatedAt: now,
            totalLeads: sql`${customers.totalLeads} + 1`,
            ...(purchased ? { hasPurchased: true } : {}),
          })
          .where(eq(customers.id, existing.id)),
      );
    } else {
      stmts.push(
        db.insert(customers).values({
          id: customerId,
          phone,
          fullName: row.fullName?.trim() || null,
          area: row.area?.trim() || null,
          notes: null,
          firstSeenAt: now,
          lastSeenAt: now,
          totalLeads: 1,
          hasPurchased: purchased,
          createdAt: now,
          updatedAt: now,
        }),
      );
    }

    stmts.push(
      db.insert(leads).values({
        id: leadId,
        customerId,
        branchId,
        assignedSaleId: saleId,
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
      }),
    );

    const modelIds = [...new Set(row.vehicleModelIds ?? [])];
    if (modelIds.length > 0) {
      stmts.push(
        db
          .insert(leadVehicleInterests)
          .values(modelIds.map((vehicleModelId) => ({ leadId, vehicleModelId }))),
      );
    }

    stmts.push(
      db.insert(leadActivities).values({
        id: newId(),
        leadId,
        userId: actor.id,
        type: 'created',
        fromValue: null,
        toValue: null,
        content: 'Imported from file',
        createdAt: now,
      }),
    );
    if (assignedMktId) {
      stmts.push(
        db.insert(leadActivities).values({
          id: newId(),
          leadId,
          userId: actor.id,
          type: 'mkt_assigned',
          fromValue: null,
          toValue: JSON.stringify({ mktId: assignedMktId }),
          content: null,
          createdAt: now,
        }),
      );
    }

    groups.push({ index: i, phone: row.phone, stmts });
  }

  // ---- Phase 5: execute. Chunk row groups so each db.batch stays small; if a chunk
  // fails (e.g. one row hits a FK error), retry it row-by-row so only the bad row is
  // skipped and reported, never the whole request. ----
  const runBatch = (stmts: SqliteBatch[]) =>
    db.batch(stmts as unknown as [SqliteBatch, ...SqliteBatch[]]);

  let pending: RowGroup[] = [];
  let pendingStmts = 0;
  // Row-by-row retries after a failed chunk cost one D1 subrequest each. Budget them so a
  // bad batch degrades gracefully instead of tripping the Worker's ~50-subrequest cap —
  // which would also kill every later chunk in this invocation. Rows refused here get a
  // retryable error; the web client re-sends them in a fresh invocation automatically.
  let rowRetryBudget = 25;
  const flush = async () => {
    if (pending.length === 0) return;
    const toRun = pending;
    pending = [];
    pendingStmts = 0;
    try {
      await runBatch(toRun.flatMap((g) => g.stmts));
      result.created += toRun.length;
    } catch {
      for (const g of toRun) {
        if (rowRetryBudget <= 0) {
          fail(g.index, g.phone, 'Đợt import quá tải — dòng này sẽ được tự thử lại');
          continue;
        }
        rowRetryBudget--;
        try {
          await runBatch(g.stmts);
          result.created++;
        } catch (e) {
          fail(g.index, g.phone, (e as Error).message);
        }
      }
    }
  };

  for (const g of groups) {
    if (pending.length > 0 && pendingStmts + g.stmts.length > BATCH_STMTS) await flush();
    pending.push(g);
    pendingStmts += g.stmts.length;
  }
  await flush();

  // Keep errors in row order regardless of which phase reported them.
  result.errors.sort((a, b) => a.row - b.row);

  return result;
}
