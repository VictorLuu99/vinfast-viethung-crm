import { eq, and, inArray } from 'drizzle-orm';
import { newId } from '@crm/shared/utils/ulid';
import { periodToRange, currentPeriod } from '@crm/shared';
import type { CreateKpiTargetInput, UpdateKpiTargetInput } from '@crm/shared';
import { users, branches } from '@crm/db';
import type { KpiTargetRow, KpiTargetInsert } from '@crm/db';
import { NotFoundError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { AppDb } from '../../lib/db.js';
import { assertCanWriteTargets, listScopeFilter } from './access.js';
import type { createKpiRepo } from './repo.js';

export interface KpiServiceDeps {
  repo: ReturnType<typeof createKpiRepo>;
  db: AppDb;
  actor: AuthedUser;
}

export interface KpiProgressItem {
  targetId: string;
  period: string;
  scope: 'sale' | 'branch';
  scopeId: string;
  scopeName: string;
  metric: 'orders_count' | 'revenue';
  targetValue: number;
  actual: number;
  percent: number;
}

// ---------------------------------------------------------------------------
// List targets
// ---------------------------------------------------------------------------
export async function listTargetsService(
  deps: KpiServiceDeps,
  opts: { period?: string; scope?: string; scopeId?: string },
): Promise<KpiTargetRow[]> {
  const filter = listScopeFilter(deps.actor);

  if (filter.kind === 'all') {
    return deps.repo.listTargets(opts);
  }

  if (filter.kind === 'sale') {
    // Sale: only own targets
    return deps.repo.listTargets({ ...opts, scope: 'sale', scopeId: filter.saleId });
  }

  // Admin: scope='branch' where scopeId=actor.branchId
  //        OR scope='sale' for sale users in the branch
  const branchId = filter.branchId;

  // Get sale users in this branch
  const saleUsers = await deps.db.query.users.findMany({
    where: and(eq(users.role, 'sale'), eq(users.branchId, branchId)),
  });
  const saleIds = saleUsers.map((u) => u.id);

  // Fetch branch-level targets
  const branchTargets = await deps.repo.listTargets({
    ...opts,
    scope: 'branch',
    scopeId: branchId,
  });

  // Fetch sale-level targets for users in this branch
  let saleTargets: KpiTargetRow[] = [];
  if (saleIds.length) {
    const all = await deps.repo.listTargets({ ...opts, scope: 'sale' });
    saleTargets = all.filter((t) => saleIds.includes(t.scopeId));
  }

  // Apply any extra caller-supplied filters
  const combined = [...branchTargets, ...saleTargets];
  if (opts.scopeId) return combined.filter((t) => t.scopeId === opts.scopeId);
  return combined;
}

// ---------------------------------------------------------------------------
// Create target (upsert)
// ---------------------------------------------------------------------------
export async function createTargetService(
  deps: KpiServiceDeps,
  input: CreateKpiTargetInput,
): Promise<KpiTargetRow> {
  assertCanWriteTargets(deps.actor);
  const now = Date.now();
  const row: KpiTargetInsert = {
    id: newId(),
    period: input.period,
    scope: input.scope,
    scopeId: input.scopeId,
    metric: input.metric,
    targetValue: input.targetValue,
    createdBy: deps.actor.id,
    createdAt: now,
    updatedAt: now,
  };
  return deps.repo.upsert(row);
}

// ---------------------------------------------------------------------------
// Update target
// ---------------------------------------------------------------------------
export async function updateTargetService(
  deps: KpiServiceDeps,
  id: string,
  input: UpdateKpiTargetInput,
): Promise<KpiTargetRow> {
  assertCanWriteTargets(deps.actor);
  const existing = await deps.repo.getById(id);
  if (!existing) throw new NotFoundError('KPI target not found');
  await deps.repo.update(id, { targetValue: input.targetValue, updatedAt: Date.now() });
  const updated = await deps.repo.getById(id);
  return updated!;
}

// ---------------------------------------------------------------------------
// Delete target
// ---------------------------------------------------------------------------
export async function deleteTargetService(deps: KpiServiceDeps, id: string): Promise<void> {
  assertCanWriteTargets(deps.actor);
  const existing = await deps.repo.getById(id);
  if (!existing) throw new NotFoundError('KPI target not found');
  await deps.repo.delete(id);
}

// ---------------------------------------------------------------------------
// Get progress
// ---------------------------------------------------------------------------
export async function getProgressService(
  deps: KpiServiceDeps,
  opts: { period?: string; scope?: string; scopeId?: string },
): Promise<KpiProgressItem[]> {
  const period = opts.period ?? currentPeriod();
  const { start, end } = periodToRange(period);

  // Load targets using same scope rules
  const targets = await listTargetsService(deps, { period, scope: opts.scope, scopeId: opts.scopeId });
  if (!targets.length) return [];

  // Separate by scope mode
  const saleTargets = targets.filter((t) => t.scope === 'sale');
  const branchTargets = targets.filter((t) => t.scope === 'branch');

  // Resolve names: users
  const saleIds = [...new Set(saleTargets.map((t) => t.scopeId))];
  const branchIds = [...new Set(branchTargets.map((t) => t.scopeId))];

  const [userRows, branchRows] = await Promise.all([
    saleIds.length
      ? deps.db.query.users.findMany({ where: inArray(users.id, saleIds) })
      : Promise.resolve([]),
    branchIds.length
      ? deps.db.query.branches.findMany({ where: inArray(branches.id, branchIds) })
      : Promise.resolve([]),
  ]);

  const userNameMap = new Map(userRows.map((u) => [u.id, u.fullName]));
  const branchNameMap = new Map(branchRows.map((b) => [b.id, b.name]));

  // Compute stats
  type StatsMap = Record<string, { count: number; revenue: number }>;
  const [saleStats, branchStats] = await Promise.all([
    saleIds.length
      ? deps.repo.computeOrderStats('sale', saleIds, start, end)
      : Promise.resolve({} as StatsMap),
    branchIds.length
      ? deps.repo.computeOrderStats('branch', branchIds, start, end)
      : Promise.resolve({} as StatsMap),
  ]);

  const items: KpiProgressItem[] = [];

  for (const t of targets) {
    const stats = t.scope === 'sale' ? saleStats[t.scopeId] : branchStats[t.scopeId];
    const actualCount = stats?.count ?? 0;
    const actualRevenue = stats?.revenue ?? 0;
    const actual = t.metric === 'orders_count' ? actualCount : actualRevenue;
    const percent =
      t.targetValue > 0 ? Math.min(999, Math.round((actual / t.targetValue) * 100)) : 0;
    const scopeName =
      t.scope === 'sale'
        ? (userNameMap.get(t.scopeId) ?? t.scopeId)
        : (branchNameMap.get(t.scopeId) ?? t.scopeId);

    items.push({
      targetId: t.id,
      period: t.period,
      scope: t.scope as 'sale' | 'branch',
      scopeId: t.scopeId,
      scopeName,
      metric: t.metric as 'orders_count' | 'revenue',
      targetValue: t.targetValue,
      actual,
      percent,
    });
  }

  return items;
}
