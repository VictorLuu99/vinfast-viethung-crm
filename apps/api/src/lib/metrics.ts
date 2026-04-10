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

export async function computeMetrics(
  db: AppDb,
  branchId: string | null,
  windowStart: number,
  windowEnd: number,
): Promise<MetricsResult> {
  const branchFilter = branchId ? eq(leads.branchId, branchId) : undefined;

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const count = async (extraFilters: any[]): Promise<number> => {
    const filters = branchFilter ? [branchFilter, ...extraFilters] : extraFilters;
    const where = filters.length > 1 ? and(...filters) : filters.length === 1 ? filters[0] : undefined;
    const result = await db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(where);
    return Number(result[0]?.c ?? 0);
  };

  const newLeads = await count([gte(leads.receivedAt, windowStart), lt(leads.receivedAt, windowEnd)]);
  const closed = await count([
    eq(leads.status, 'purchased'),
    gte(leads.closedAt, windowStart),
    lt(leads.closedAt, windowEnd),
  ]);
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
