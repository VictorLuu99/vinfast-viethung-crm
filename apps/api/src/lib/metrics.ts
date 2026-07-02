import { and, eq, gte, lt, sql } from 'drizzle-orm';
import { leads } from '@crm/db';
import type { AppDb } from './db.js';
import { DAY_MS } from './time.js';

export interface MetricsResult {
  newLeads: number;
  closed: number;
  hotUnresolved: number;
  stale24h: number;
  uncontacted: number;
}

/**
 * windowStart/windowEnd = null → all-time: newLeads counts every lead and
 * closed counts by status (not closedAt), matching the dashboard charts.
 */
export async function computeMetrics(
  db: AppDb,
  branchId: string | null,
  windowStart: number | null,
  windowEnd: number | null,
): Promise<MetricsResult> {
  const branchFilter = branchId ? eq(leads.branchId, branchId) : undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const count = async (extraFilters: any[]): Promise<number> => {
    const filters = branchFilter ? [branchFilter, ...extraFilters] : extraFilters;
    const where = filters.length > 1 ? and(...filters) : filters.length === 1 ? filters[0] : undefined;
    const result = await db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(where);
    return Number(result[0]?.c ?? 0);
  };

  const windowed = windowStart !== null && windowEnd !== null;
  const newLeads = windowed
    ? await count([gte(leads.receivedAt, windowStart!), lt(leads.receivedAt, windowEnd!)])
    : await count([]);
  const closed = windowed
    ? await count([
        eq(leads.status, 'purchased'),
        gte(leads.closedAt, windowStart!),
        lt(leads.closedAt, windowEnd!),
      ])
    : await count([eq(leads.status, 'purchased')]);
  const hotUnresolved = await count([
    eq(leads.priority, 'hot'),
    sql`${leads.status} NOT IN ('purchased','lost','closing','deposit','installment')`,
  ]);
  const stale24h = await count([
    sql`${leads.status} NOT IN ('purchased','lost')`,
    sql`${leads.lastStatusAt} < ${Date.now() - DAY_MS}`,
  ]);
  const uncontacted = await count([eq(leads.status, 'uncontacted')]);

  return { newLeads, closed, hotUnresolved, stale24h, uncontacted };
}
