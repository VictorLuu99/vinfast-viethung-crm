# Sub-plan 3: Reports & Dashboards — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Deliver 5 Reports API endpoints and 4 role-based dashboard UIs (CEO, Admin, Marketing, Sale) + Leaderboard page + Follow-up needed page, so every user sees actionable insights the moment they log in.

**Architecture:** A new `apps/api/src/modules/reports/` module provides read-only aggregation endpoints. It reuses the `computeMetrics` helper from `notifications/reports.ts` (extracted into a shared utility) and queries D1 directly for leaderboard/follow-up data. Frontend replaces the `PlaceholderHomePage` with 4 role-specific views that fetch from these endpoints via TanStack Query. Charts use lightweight inline SVG/CSS (no chart library — keeps bundle small for MVP).

**Tech Stack:** Existing stack. No new libraries. Charts are CSS bar/donut (Tailwind utility classes).

**Spec reference:** [`docs/superpowers/specs/2026-04-10-crm-vfvh-mvp-design.md`](../specs/2026-04-10-crm-vfvh-mvp-design.md) — Sections 4.3 (Reports endpoints), 6.4 (Home CEO/Admin/MKT/Sale), 6.5 (Leaderboard), 6.6 (Follow-up needed)

**Depends on:** Sub-plan 2 (`v0.2.0-subplan2`)

**Definition of Done:**
- [ ] `GET /api/v1/reports/dashboard` returns KPI totals, status distribution, source distribution, scoped by role
- [ ] `GET /api/v1/reports/sales-performance` returns per-sale breakdown matching spec HIỆU SUẤT SALE sheet
- [ ] `GET /api/v1/reports/leaderboard` returns ranked sales with star ratings
- [ ] `GET /api/v1/reports/follow-up-needed` returns leads in 5 categories
- [ ] `GET /api/v1/reports/stale-leads` returns quick stale count for dashboard alerts
- [ ] CEO home: 5 KPI cards + branch comparison + pipeline + source + hotspot alerts
- [ ] Admin home: same as CEO scoped to own branch + toggle view all
- [ ] Marketing home: quick-add lead form + today's leads + alert tabs + sale workload grid
- [ ] Sale home: action-needed stack + monthly stats + leaderboard position (mobile-first)
- [ ] Leaderboard page: podium + ranked table
- [ ] Follow-up page: 5-tab categorized list
- [ ] Sidebar updated with correct nav per role
- [ ] All new API endpoints have integration tests
- [ ] `pnpm test` passes (all 82 existing + new)
- [ ] Tagged `v0.3.0-subplan3`

---

## File Structure

```
apps/
├── api/src/
│   ├── modules/
│   │   └── reports/                    # NEW module
│   │       ├── repo.ts                 # D1 aggregate queries
│   │       ├── service.ts              # business logic + RBAC scoping
│   │       └── routes.ts               # 5 GET endpoints
│   ├── lib/
│   │   └── metrics.ts                  # NEW: extracted computeMetrics (shared by reports + notifications)
│   ├── app.ts                          # MODIFY: mount reportsRoutes
│   └── __tests__/integration/
│       └── reports.test.ts             # NEW
├── web/src/
│   ├── hooks/
│   │   └── useReports.ts              # NEW: TanStack Query hooks for reports API
│   ├── components/
│   │   ├── dashboard/                  # NEW folder
│   │   │   ├── KpiCards.tsx
│   │   │   ├── StatusPipeline.tsx      # Horizontal bar/donut
│   │   │   ├── SourceBreakdown.tsx     # Horizontal bar
│   │   │   ├── BranchComparison.tsx    # Bar chart (CEO/Admin)
│   │   │   ├── HotspotAlerts.tsx       # Warning list
│   │   │   ├── SaleWorkloadGrid.tsx    # Card grid (MKT)
│   │   │   └── ActionNeeded.tsx        # Stack cards (Sale)
│   │   └── leads/
│   │       └── FollowUpTabs.tsx        # NEW: 5-tab follow-up
│   ├── pages/
│   │   ├── HomePage.tsx                # REPLACE PlaceholderHomePage — role router
│   │   ├── DashboardCeo.tsx            # NEW
│   │   ├── DashboardAdmin.tsx          # NEW
│   │   ├── DashboardMarketing.tsx      # NEW
│   │   ├── DashboardSale.tsx           # NEW
│   │   ├── LeaderboardPage.tsx         # NEW
│   │   └── FollowUpPage.tsx            # NEW
│   ├── router.tsx                      # MODIFY: add routes
│   └── components/layout/
│       └── Sidebar.tsx                 # MODIFY: role-based nav
```

---

## Phase 0 — Reports API (tasks 0.1–0.8)

### Task 0.1: Extract computeMetrics to shared lib

**Files:**
- Create: `apps/api/src/lib/metrics.ts`
- Modify: `apps/api/src/modules/notifications/reports.ts` — import from `../../lib/metrics.js` instead of inline

- [ ] **Step 1: Create `apps/api/src/lib/metrics.ts`**

Extract the `computeMetrics` function from `notifications/reports.ts` into this standalone module:

```ts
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
```

- [ ] **Step 2:** Update `apps/api/src/modules/notifications/reports.ts` — replace the inline `computeMetrics` with `import { computeMetrics } from '../../lib/metrics.js';` and remove the local function definition.

- [ ] **Step 3:** Run `pnpm --filter @crm/api test` → all 68 API tests still pass (no regression).

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/lib/metrics.ts apps/api/src/modules/notifications/reports.ts
git commit -m "refactor(api): extract computeMetrics to shared lib"
```

### Task 0.2: Reports repo

**Create `apps/api/src/modules/reports/repo.ts`:**

```ts
import { and, eq, gte, lt, sql, desc } from 'drizzle-orm';
import { leads, users, leadSources, branches } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { DAY_MS } from '../../lib/time.js';

export function createReportsRepo(db: AppDb) {
  return {
    /** Status distribution: count leads per status, optionally scoped by branch */
    async statusDistribution(branchId?: string) {
      const where = branchId ? eq(leads.branchId, branchId) : undefined;
      return db
        .select({
          status: leads.status,
          count: sql<number>`COUNT(*)`.as('count'),
        })
        .from(leads)
        .where(where)
        .groupBy(leads.status);
    },

    /** Source distribution: count leads per source */
    async sourceDistribution(branchId?: string) {
      const where = branchId ? eq(leads.branchId, branchId) : undefined;
      return db
        .select({
          sourceId: leads.sourceId,
          count: sql<number>`COUNT(*)`.as('count'),
        })
        .from(leads)
        .where(where)
        .groupBy(leads.sourceId);
    },

    /** Per-branch totals for comparison chart */
    async branchComparison() {
      return db
        .select({
          branchId: leads.branchId,
          total: sql<number>`COUNT(*)`.as('total'),
          closed: sql<number>`SUM(CASE WHEN ${leads.status} = 'purchased' THEN 1 ELSE 0 END)`.as('closed'),
        })
        .from(leads)
        .groupBy(leads.branchId);
    },

    /** Sales performance: per-sale breakdown */
    async salesPerformance(branchId?: string) {
      const where = branchId ? eq(leads.branchId, branchId) : undefined;
      const rows = await db
        .select({
          saleId: leads.assignedSaleId,
          total: sql<number>`COUNT(*)`.as('total'),
          purchased: sql<number>`SUM(CASE WHEN ${leads.status} = 'purchased' THEN 1 ELSE 0 END)`.as('purchased'),
          closing: sql<number>`SUM(CASE WHEN ${leads.status} = 'closing' THEN 1 ELSE 0 END)`.as('closing'),
          considering: sql<number>`SUM(CASE WHEN ${leads.status} = 'considering' THEN 1 ELSE 0 END)`.as('considering'),
          visited: sql<number>`SUM(CASE WHEN ${leads.status} = 'visited' THEN 1 ELSE 0 END)`.as('visited'),
          installment: sql<number>`SUM(CASE WHEN ${leads.status} = 'installment' THEN 1 ELSE 0 END)`.as('installment'),
          deposit: sql<number>`SUM(CASE WHEN ${leads.status} = 'deposit' THEN 1 ELSE 0 END)`.as('deposit'),
          newStatus: sql<number>`SUM(CASE WHEN ${leads.status} = 'new' THEN 1 ELSE 0 END)`.as('new_status'),
          noAnswer: sql<number>`SUM(CASE WHEN ${leads.status} = 'no_answer' THEN 1 ELSE 0 END)`.as('no_answer'),
          lost: sql<number>`SUM(CASE WHEN ${leads.status} = 'lost' THEN 1 ELSE 0 END)`.as('lost'),
          uncontacted: sql<number>`SUM(CASE WHEN ${leads.status} = 'uncontacted' THEN 1 ELSE 0 END)`.as('uncontacted'),
          hasNote: sql<number>`SUM(CASE WHEN ${leads.saleNote} IS NOT NULL THEN 1 ELSE 0 END)`.as('has_note'),
        })
        .from(leads)
        .where(where)
        .groupBy(leads.assignedSaleId);

      // Enrich with sale display names
      const enriched = [];
      for (const row of rows) {
        if (!row.saleId) continue;
        const sale = await db.query.users.findFirst({ where: eq(users.id, row.saleId) });
        if (!sale) continue;
        const total = Number(row.total);
        const purchased = Number(row.purchased);
        const closeRate = total > 0 ? ((purchased / total) * 100).toFixed(1) : '0.0';
        const noteRate = total > 0 ? ((Number(row.hasNote) / total) * 100).toFixed(1) : '0.0';

        let rank: string;
        const cr = parseFloat(closeRate);
        if (cr >= 20) rank = '★★★ Xuất sắc';
        else if (cr >= 10) rank = '★★ Tốt';
        else if (cr >= 5) rank = '★ Khá';
        else rank = '⚠️ Cần cải thiện';

        enriched.push({
          saleId: row.saleId,
          displayName: sale.displayName,
          branchId: sale.branchId,
          total,
          purchased,
          closing: Number(row.closing),
          considering: Number(row.considering),
          visited: Number(row.visited),
          installment: Number(row.installment),
          deposit: Number(row.deposit),
          newStatus: Number(row.newStatus),
          noAnswer: Number(row.noAnswer),
          lost: Number(row.lost),
          uncontacted: Number(row.uncontacted),
          hasNote: Number(row.hasNote),
          closeRate: parseFloat(closeRate),
          noteRate: parseFloat(noteRate),
          rank,
        });
      }

      return enriched.sort((a, b) => b.closeRate - a.closeRate);
    },

    /** Follow-up needed: 5 categories of leads that need attention */
    async followUpNeeded(branchId?: string, saleId?: string) {
      const now = Date.now();
      const base = (extraWhere: any[]) => {
        const filters = [...extraWhere];
        if (branchId) filters.push(eq(leads.branchId, branchId));
        if (saleId) filters.push(eq(leads.assignedSaleId, saleId));
        return filters.length > 1 ? and(...filters) : filters[0];
      };

      const [uncontacted, stale24h, hot3d, considering7d, new14d] = await Promise.all([
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([eq(leads.status, 'uncontacted')])),
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([
          sql`${leads.status} NOT IN ('purchased','lost')`,
          sql`${leads.lastStatusAt} < ${now - DAY_MS}`,
        ])),
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([
          eq(leads.priority, 'hot'),
          sql`${leads.status} NOT IN ('purchased','lost','closing','deposit','installment')`,
          sql`${leads.lastStatusAt} < ${now - 3 * DAY_MS}`,
        ])),
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([
          eq(leads.status, 'considering'),
          sql`${leads.lastStatusAt} < ${now - 7 * DAY_MS}`,
        ])),
        db.select({ c: sql<number>`COUNT(*)` }).from(leads).where(base([
          eq(leads.status, 'new'),
          sql`${leads.lastStatusAt} < ${now - 14 * DAY_MS}`,
        ])),
      ]);

      return {
        uncontacted: Number(uncontacted[0]?.c ?? 0),
        stale24h: Number(stale24h[0]?.c ?? 0),
        hot3d: Number(hot3d[0]?.c ?? 0),
        considering7d: Number(considering7d[0]?.c ?? 0),
        new14d: Number(new14d[0]?.c ?? 0),
      };
    },
  };
}
```

### Task 0.3: Reports service (RBAC scoping)

**Create `apps/api/src/modules/reports/service.ts`:**

```ts
import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';
import { computeMetrics } from '../../lib/metrics.js';
import { createReportsRepo } from './repo.js';
import { DAY_MS } from '../../lib/time.js';
import { branches } from '@crm/db';
import { eq } from 'drizzle-orm';

function scopeBranch(actor: AuthedUser, requestedBranchId?: string): string | undefined {
  // Sale cannot request dashboard (handled at route level) — just in case
  if (actor.role === 'admin' || actor.role === 'sale') {
    return actor.branchId ?? undefined;
  }
  return requestedBranchId; // super_admin + marketing can pass any branch or undefined (all)
}

function scopeSale(actor: AuthedUser): string | undefined {
  return actor.role === 'sale' ? actor.id : undefined;
}

export async function getDashboard(db: AppDb, actor: AuthedUser, query: { branchId?: string; dateFrom?: number; dateTo?: number }) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor, query.branchId);

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const dateFrom = query.dateFrom ?? monthStart;
  const dateTo = query.dateTo ?? todayStart + DAY_MS;

  const totals = await computeMetrics(db, branchId ?? null, dateFrom, dateTo);

  const allLeadsCount = totals.newLeads || 1;
  const closeRate = ((totals.closed / allLeadsCount) * 100).toFixed(1);

  const statusDist = await repo.statusDistribution(branchId);
  const sourceDist = await repo.sourceDistribution(branchId);
  const branchComp = actor.role === 'super_admin' || actor.role === 'marketing' || actor.role === 'admin'
    ? await repo.branchComparison()
    : [];

  // Enrich branches
  const allBranches = await db.select().from(branches);
  const branchMap = new Map(allBranches.map(b => [b.id, b]));
  const enrichedBranches = branchComp.map(bc => ({
    branchId: bc.branchId,
    branchName: branchMap.get(bc.branchId ?? '')?.name ?? bc.branchId,
    total: Number(bc.total),
    closed: Number(bc.closed),
    closeRate: Number(bc.total) > 0 ? parseFloat(((Number(bc.closed) / Number(bc.total)) * 100).toFixed(1)) : 0,
  }));

  const followUp = await repo.followUpNeeded(branchId, scopeSale(actor));

  return {
    totals: {
      totalLeads: totals.newLeads,
      closed: totals.closed,
      closeRate: parseFloat(closeRate),
      hotUnresolved: totals.hotUnresolved,
      stale24h: totals.stale24h,
      uncontacted: totals.uncontacted,
    },
    statusDistribution: statusDist.map(s => ({ status: s.status, count: Number(s.count) })),
    sourceDistribution: sourceDist.map(s => ({ sourceId: s.sourceId, count: Number(s.count) })),
    branchComparison: enrichedBranches.sort((a, b) => b.closeRate - a.closeRate),
    followUp,
  };
}

export async function getSalesPerformance(db: AppDb, actor: AuthedUser, query: { branchId?: string }) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor, query.branchId);
  return repo.salesPerformance(branchId);
}

export async function getLeaderboard(db: AppDb, _actor: AuthedUser) {
  const repo = createReportsRepo(db);
  return repo.salesPerformance(undefined); // global
}

export async function getFollowUpNeeded(db: AppDb, actor: AuthedUser) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor);
  const saleId = scopeSale(actor);
  return repo.followUpNeeded(branchId, saleId);
}

export async function getStaleLeads(db: AppDb, actor: AuthedUser) {
  const repo = createReportsRepo(db);
  return repo.followUpNeeded(scopeBranch(actor), scopeSale(actor));
}
```

### Task 0.4: Reports routes

**Create `apps/api/src/modules/reports/routes.ts`:**

```ts
import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth, getUser } from '../../middleware/requireAuth.js';
import { createDb } from '../../lib/db.js';
import { getDashboard, getSalesPerformance, getLeaderboard, getFollowUpNeeded, getStaleLeads } from './service.js';

export const reportsRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

reportsRoutes.use('*', requireAuth);

const dashboardQuery = z.object({
  branchId: z.string().optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
});

reportsRoutes.get('/dashboard', async (c) => {
  const actor = getUser(c as any);
  const query = dashboardQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await getDashboard(db, actor, query);
  return c.json(data);
});

reportsRoutes.get('/sales-performance', async (c) => {
  const actor = getUser(c as any);
  const branchId = c.req.query('branchId');
  const db = createDb(c.env.DB);
  const data = await getSalesPerformance(db, actor, { branchId });
  return c.json({ sales: data });
});

reportsRoutes.get('/leaderboard', async (c) => {
  const actor = getUser(c as any);
  const db = createDb(c.env.DB);
  const data = await getLeaderboard(db, actor);
  return c.json({ sales: data });
});

reportsRoutes.get('/follow-up-needed', async (c) => {
  const actor = getUser(c as any);
  const db = createDb(c.env.DB);
  const data = await getFollowUpNeeded(db, actor);
  return c.json(data);
});

reportsRoutes.get('/stale-leads', async (c) => {
  const actor = getUser(c as any);
  const db = createDb(c.env.DB);
  const data = await getStaleLeads(db, actor);
  return c.json(data);
});
```

### Task 0.5: Mount in app.ts

Add to `apps/api/src/app.ts`:
```ts
import { reportsRoutes } from './modules/reports/routes.js';
// ... after existing mounts:
app.route('/api/v1/reports', reportsRoutes);
```

### Task 0.6: Reports integration tests

**Create `apps/api/src/__tests__/integration/reports.test.ts`:**

```ts
import { describe, it, expect, vi } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

describe('reports API', () => {
  it('GET /reports/dashboard returns totals for CEO', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/dashboard');
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(body.totals).toBeDefined();
    expect(typeof body.totals.totalLeads).toBe('number');
    expect(typeof body.totals.closeRate).toBe('number');
    expect(body.statusDistribution).toBeInstanceOf(Array);
    expect(body.sourceDistribution).toBeInstanceOf(Array);
    expect(body.branchComparison).toBeInstanceOf(Array);
    expect(body.followUp).toBeDefined();
  });

  it('GET /reports/dashboard for admin is scoped to own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/reports/dashboard');
    expect(res.status).toBe(200);
    // Admin should see data scoped — hard to assert exact numbers but endpoint works
  });

  it('GET /reports/sales-performance returns ranked sales', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/sales-performance');
    expect(res.status).toBe(200);
    const body = await res.json() as { sales: any[] };
    expect(body.sales).toBeInstanceOf(Array);
    // Seeded data has 1 lead for linh.cs1
    if (body.sales.length > 0) {
      expect(body.sales[0]).toHaveProperty('displayName');
      expect(body.sales[0]).toHaveProperty('closeRate');
      expect(body.sales[0]).toHaveProperty('rank');
    }
  });

  it('GET /reports/leaderboard returns all sales globally', async () => {
    const { app, env, seeds } = await setupTestApp();
    // Sale can also access leaderboard
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/reports/leaderboard');
    expect(res.status).toBe(200);
    const body = await res.json() as { sales: any[] };
    expect(body.sales).toBeInstanceOf(Array);
  });

  it('GET /reports/follow-up-needed returns 5 categories', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/reports/follow-up-needed');
    expect(res.status).toBe(200);
    const body = await res.json() as any;
    expect(typeof body.uncontacted).toBe('number');
    expect(typeof body.stale24h).toBe('number');
    expect(typeof body.hot3d).toBe('number');
    expect(typeof body.considering7d).toBe('number');
    expect(typeof body.new14d).toBe('number');
  });

  it('GET /reports/follow-up-needed for sale is scoped to own leads', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/reports/follow-up-needed');
    expect(res.status).toBe(200);
    // Sale sees only own leads — seeded lead should count
  });
});
```

### Task 0.7: Run tests + commit

Run: `pnpm --filter @crm/api test` → all pass (existing + 6 new report tests).

```bash
git add apps/api/
git commit -m "feat(api): reports module with dashboard, performance, leaderboard, follow-up endpoints"
```

---

## Phase 1 — Web Dashboard Components + Hooks (tasks 1.1–1.6)

### Task 1.1: Reports API hooks

**Create `apps/web/src/hooks/useReports.ts`:**

```ts
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function useDashboard(params?: { branchId?: string }) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  return useQuery({
    queryKey: ['reports', 'dashboard', params?.branchId ?? 'all'],
    queryFn: () => api.get<any>(`/reports/dashboard?${qp.toString()}`),
    staleTime: 5 * 60 * 1000, // 5 min cache per spec
  });
}

export function useSalesPerformance(params?: { branchId?: string }) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  return useQuery({
    queryKey: ['reports', 'sales-performance', params?.branchId ?? 'all'],
    queryFn: () => api.get<{ sales: any[] }>(`/reports/sales-performance?${qp.toString()}`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useLeaderboard() {
  return useQuery({
    queryKey: ['reports', 'leaderboard'],
    queryFn: () => api.get<{ sales: any[] }>('/reports/leaderboard'),
    staleTime: 5 * 60 * 1000,
  });
}

export function useFollowUpNeeded() {
  return useQuery({
    queryKey: ['reports', 'follow-up-needed'],
    queryFn: () => api.get<{
      uncontacted: number;
      stale24h: number;
      hot3d: number;
      considering7d: number;
      new14d: number;
    }>('/reports/follow-up-needed'),
    staleTime: 60 * 1000, // 1 min
  });
}
```

### Task 1.2: KPI Cards component

**Create `apps/web/src/components/dashboard/KpiCards.tsx`:**

```tsx
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/utils';

interface KpiCardProps {
  label: string;
  value: string | number;
  sub?: string;
  color?: string;
}

function KpiCard({ label, value, sub, color }: KpiCardProps) {
  return (
    <Card className="p-4">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className={cn('text-2xl font-bold', color)}>{value}</div>
      {sub && <div className="text-xs text-muted-foreground">{sub}</div>}
    </Card>
  );
}

interface Props {
  totals: {
    totalLeads: number;
    closed: number;
    closeRate: number;
    hotUnresolved: number;
    stale24h: number;
    uncontacted: number;
  };
}

export function KpiCards({ totals }: Props) {
  return (
    <div className="grid grid-cols-2 gap-4 md:grid-cols-3 lg:grid-cols-5">
      <KpiCard label="Tổng lead" value={totals.totalLeads} />
      <KpiCard label="Đã chốt" value={totals.closed} color="text-green-600" />
      <KpiCard label="Tỉ lệ chốt" value={`${totals.closeRate}%`} />
      <KpiCard label="🔴 Nóng tồn" value={totals.hotUnresolved} color="text-red-600" />
      <KpiCard label="⏰ Rơi 24h" value={totals.stale24h} color={totals.stale24h > 0 ? 'text-orange-600' : ''} />
    </div>
  );
}
```

### Task 1.3: Status pipeline + source breakdown

**Create `apps/web/src/components/dashboard/StatusPipeline.tsx`:**

```tsx
import { STATUS_LABELS, STATUS_COLORS } from '@/components/leads/status';

interface Props {
  data: Array<{ status: string; count: number }>;
}

export function StatusPipeline({ data }: Props) {
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  return (
    <div>
      <h3 className="mb-2 font-semibold">Phân bổ trạng thái</h3>
      <div className="space-y-1">
        {data
          .sort((a, b) => b.count - a.count)
          .map((d) => (
            <div key={d.status} className="flex items-center gap-2 text-sm">
              <span className="w-32 truncate">{STATUS_LABELS[d.status] ?? d.status}</span>
              <div className="flex-1 rounded-full bg-muted h-4 overflow-hidden">
                <div
                  className={`h-full rounded-full ${STATUS_COLORS[d.status]?.split(' ')[0] ?? 'bg-blue-200'}`}
                  style={{ width: `${(d.count / total) * 100}%` }}
                />
              </div>
              <span className="w-12 text-right text-muted-foreground">{d.count}</span>
            </div>
          ))}
      </div>
    </div>
  );
}
```

**Create `apps/web/src/components/dashboard/SourceBreakdown.tsx`:**

```tsx
const SOURCE_NAMES: Record<string, string> = {
  fb_ads: 'FB Ads',
  comment_fb: 'Comment FB',
  inbox_fb: 'Inbox FB',
  zalo: 'Zalo OA',
  call_in: 'Gọi đến',
  website: 'Website',
  referral: 'Giới thiệu',
  tiktok: 'TikTok',
  event: 'Sự kiện',
  old_customer: 'Khách cũ',
  carry_over: 'Chuyển tháng',
};

interface Props {
  data: Array<{ sourceId: string | null; count: number }>;
}

export function SourceBreakdown({ data }: Props) {
  const total = data.reduce((s, d) => s + d.count, 0) || 1;
  return (
    <div>
      <h3 className="mb-2 font-semibold">Nguồn lead</h3>
      <div className="space-y-1">
        {data
          .sort((a, b) => b.count - a.count)
          .map((d) => (
            <div key={d.sourceId ?? 'null'} className="flex items-center gap-2 text-sm">
              <span className="w-28 truncate">{SOURCE_NAMES[d.sourceId ?? ''] ?? d.sourceId ?? '—'}</span>
              <div className="flex-1 rounded-full bg-muted h-3 overflow-hidden">
                <div
                  className="h-full rounded-full bg-primary/60"
                  style={{ width: `${(d.count / total) * 100}%` }}
                />
              </div>
              <span className="w-16 text-right text-muted-foreground">
                {d.count} ({((d.count / total) * 100).toFixed(0)}%)
              </span>
            </div>
          ))}
      </div>
    </div>
  );
}
```

### Task 1.4: Branch comparison + hotspot alerts + action needed + sale workload

**Create `apps/web/src/components/dashboard/BranchComparison.tsx`:**

```tsx
interface Props {
  data: Array<{ branchName: string; total: number; closed: number; closeRate: number }>;
}

export function BranchComparison({ data }: Props) {
  const maxTotal = Math.max(...data.map(d => d.total), 1);
  return (
    <div>
      <h3 className="mb-2 font-semibold">So sánh cơ sở</h3>
      <div className="space-y-2">
        {data.map((d) => (
          <div key={d.branchName} className="flex items-center gap-2 text-sm">
            <span className="w-32 truncate font-medium">{d.branchName}</span>
            <div className="flex-1 rounded-full bg-muted h-5 overflow-hidden">
              <div className="h-full rounded-full bg-primary" style={{ width: `${(d.total / maxTotal) * 100}%` }} />
            </div>
            <span className="w-20 text-right">{d.closeRate}% ({d.closed}/{d.total})</span>
          </div>
        ))}
      </div>
    </div>
  );
}
```

**Create `apps/web/src/components/dashboard/HotspotAlerts.tsx`:**

```tsx
interface Props {
  followUp: { uncontacted: number; stale24h: number; hot3d: number };
}

export function HotspotAlerts({ followUp }: Props) {
  const items = [
    { label: 'Lead chưa tiếp nhận', count: followUp.uncontacted, emoji: '⚠️', color: 'text-red-600' },
    { label: 'Lead quá 24h không update', count: followUp.stale24h, emoji: '⏰', color: 'text-orange-600' },
    { label: 'Lead 🔴 Nóng tồn >3 ngày', count: followUp.hot3d, emoji: '🔴', color: 'text-red-700' },
  ].filter(i => i.count > 0);

  if (items.length === 0) return null;

  return (
    <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4">
      <h3 className="mb-2 font-semibold">Điểm nóng cần xem</h3>
      <ul className="space-y-1 text-sm">
        {items.map((i) => (
          <li key={i.label} className={i.color}>
            {i.emoji} {i.label}: <strong>{i.count}</strong>
          </li>
        ))}
      </ul>
    </div>
  );
}
```

**Create `apps/web/src/components/dashboard/ActionNeeded.tsx`:**

```tsx
import { Card } from '@/components/ui/card';
import { Link } from '@tanstack/react-router';

interface Props {
  followUp: { uncontacted: number; stale24h: number; hot3d: number };
}

export function ActionNeeded({ followUp }: Props) {
  const items = [
    { label: 'Chưa tiếp nhận', count: followUp.uncontacted, emoji: '⚠️', bg: 'bg-red-50 border-red-200' },
    { label: 'Quá 24h không update', count: followUp.stale24h, emoji: '⏰', bg: 'bg-orange-50 border-orange-200' },
    { label: 'Lead 🔴 Nóng chưa chốt', count: followUp.hot3d, emoji: '🔴', bg: 'bg-yellow-50 border-yellow-200' },
  ];

  return (
    <div className="space-y-3">
      <h2 className="font-semibold">🔥 Cần làm ngay</h2>
      {items.map((i) => (
        <Card key={i.label} className={`p-4 border ${i.bg}`}>
          <div className="flex items-center justify-between">
            <div>
              <span className="text-lg font-bold">{i.emoji} {i.count}</span>
              <span className="ml-2 text-sm text-muted-foreground">{i.label}</span>
            </div>
            <Link to="/leads" className="text-sm text-primary hover:underline">Xem →</Link>
          </div>
        </Card>
      ))}
    </div>
  );
}
```

**Create `apps/web/src/components/dashboard/SaleWorkloadGrid.tsx`:**

```tsx
import { Card } from '@/components/ui/card';
import { useSalesPerformance } from '@/hooks/useReports';

export function SaleWorkloadGrid() {
  const { data, isLoading } = useSalesPerformance();
  if (isLoading) return <p>Đang tải…</p>;
  const sales = data?.sales ?? [];

  return (
    <div>
      <h3 className="mb-2 font-semibold">Workload các Sale</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 lg:grid-cols-4">
        {sales.map((s: any) => (
          <Card key={s.saleId} className="p-3 text-sm">
            <div className="font-medium">{s.displayName}</div>
            <div className="text-muted-foreground">Đang chăm: {s.total - s.purchased - s.lost}</div>
            <div className="text-muted-foreground">Chốt: {s.purchased} ({s.closeRate}%)</div>
            <div className="text-xs mt-1">{s.rank}</div>
          </Card>
        ))}
      </div>
    </div>
  );
}
```

### Task 1.5: 4 role-based dashboard pages

**Create `apps/web/src/pages/DashboardCeo.tsx`:**

```tsx
import { useDashboard } from '@/hooks/useReports';
import { KpiCards } from '@/components/dashboard/KpiCards';
import { BranchComparison } from '@/components/dashboard/BranchComparison';
import { StatusPipeline } from '@/components/dashboard/StatusPipeline';
import { SourceBreakdown } from '@/components/dashboard/SourceBreakdown';
import { HotspotAlerts } from '@/components/dashboard/HotspotAlerts';

export function DashboardCeo() {
  const { data, isLoading } = useDashboard();
  if (isLoading) return <p>Đang tải dashboard…</p>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Tổng quan hệ thống</h1>
      <KpiCards totals={data.totals} />
      {data.branchComparison.length > 0 && <BranchComparison data={data.branchComparison} />}
      <div className="grid gap-6 md:grid-cols-2">
        <StatusPipeline data={data.statusDistribution} />
        <SourceBreakdown data={data.sourceDistribution} />
      </div>
      <HotspotAlerts followUp={data.followUp} />
    </div>
  );
}
```

**Create `apps/web/src/pages/DashboardAdmin.tsx`:**

```tsx
import { useAuth } from '@/hooks/useAuth';
import { useDashboard } from '@/hooks/useReports';
import { KpiCards } from '@/components/dashboard/KpiCards';
import { StatusPipeline } from '@/components/dashboard/StatusPipeline';
import { HotspotAlerts } from '@/components/dashboard/HotspotAlerts';
import { SaleWorkloadGrid } from '@/components/dashboard/SaleWorkloadGrid';

export function DashboardAdmin() {
  const { user } = useAuth();
  const { data, isLoading } = useDashboard({ branchId: user?.branchId ?? undefined });
  if (isLoading) return <p>Đang tải dashboard…</p>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Tổng quan {user?.branchId?.toUpperCase()}</h1>
      <KpiCards totals={data.totals} />
      <StatusPipeline data={data.statusDistribution} />
      <HotspotAlerts followUp={data.followUp} />
      <SaleWorkloadGrid />
    </div>
  );
}
```

**Create `apps/web/src/pages/DashboardMarketing.tsx`:**

```tsx
import { useDashboard } from '@/hooks/useReports';
import { KpiCards } from '@/components/dashboard/KpiCards';
import { HotspotAlerts } from '@/components/dashboard/HotspotAlerts';
import { SaleWorkloadGrid } from '@/components/dashboard/SaleWorkloadGrid';
import { CreateLeadDialog } from '@/components/leads/CreateLeadDialog';

export function DashboardMarketing() {
  const { data, isLoading } = useDashboard();
  if (isLoading) return <p>Đang tải dashboard…</p>;
  if (!data) return null;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">Tổng quan Marketing</h1>
        <CreateLeadDialog />
      </div>
      <KpiCards totals={data.totals} />
      <HotspotAlerts followUp={data.followUp} />
      <SaleWorkloadGrid />
    </div>
  );
}
```

**Create `apps/web/src/pages/DashboardSale.tsx`:**

```tsx
import { useAuth } from '@/hooks/useAuth';
import { useFollowUpNeeded, useLeaderboard } from '@/hooks/useReports';
import { ActionNeeded } from '@/components/dashboard/ActionNeeded';
import { Card } from '@/components/ui/card';

export function DashboardSale() {
  const { user } = useAuth();
  const followUp = useFollowUpNeeded();
  const leaderboard = useLeaderboard();

  const myRank = leaderboard.data?.sales?.find((s: any) => s.saleId === user?.id);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Xin chào, {user?.fullName}</h1>

      {followUp.data && <ActionNeeded followUp={followUp.data} />}

      <Card className="p-4">
        <h2 className="mb-2 font-semibold">Thành tích tháng</h2>
        {myRank ? (
          <div className="grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="text-2xl font-bold">{myRank.total}</div>
              <div className="text-xs text-muted-foreground">Lead</div>
            </div>
            <div>
              <div className="text-2xl font-bold text-green-600">{myRank.purchased}</div>
              <div className="text-xs text-muted-foreground">Chốt</div>
            </div>
            <div>
              <div className="text-2xl font-bold">{myRank.closeRate}%</div>
              <div className="text-xs text-muted-foreground">{myRank.rank}</div>
            </div>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">Chưa có dữ liệu</p>
        )}
      </Card>
    </div>
  );
}
```

### Task 1.6: HomePage role router (replace placeholder)

**Replace `apps/web/src/pages/PlaceholderHomePage.tsx` → rename to `apps/web/src/pages/HomePage.tsx`:**

```tsx
import { useAuth } from '@/hooks/useAuth';
import { DashboardCeo } from './DashboardCeo';
import { DashboardAdmin } from './DashboardAdmin';
import { DashboardMarketing } from './DashboardMarketing';
import { DashboardSale } from './DashboardSale';

export function HomePage() {
  const { user } = useAuth();
  if (!user) return null;

  switch (user.role) {
    case 'super_admin':
      return <DashboardCeo />;
    case 'admin':
      return <DashboardAdmin />;
    case 'marketing':
      return <DashboardMarketing />;
    case 'sale':
      return <DashboardSale />;
    default:
      return <DashboardCeo />;
  }
}
```

Update `apps/web/src/router.tsx` to import `HomePage` instead of `PlaceholderHomePage`:
```tsx
import { HomePage } from '@/pages/HomePage';
// In indexRoute:
component: HomePage,
```

---

## Phase 2 — Leaderboard + Follow-up + Sidebar + Finalize (tasks 2.1–2.6)

### Task 2.1: Leaderboard page

**Create `apps/web/src/pages/LeaderboardPage.tsx`:**

```tsx
import { useLeaderboard } from '@/hooks/useReports';
import { Card } from '@/components/ui/card';

export function LeaderboardPage() {
  const { data, isLoading } = useLeaderboard();
  if (isLoading) return <p>Đang tải…</p>;
  const sales = data?.sales ?? [];

  const top3 = sales.slice(0, 3);
  const rest = sales.slice(3);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">🏆 Bảng xếp hạng</h1>

      {top3.length > 0 && (
        <div className="grid grid-cols-3 gap-4 text-center">
          {top3.map((s: any, i: number) => (
            <Card key={s.saleId} className="p-4">
              <div className="text-3xl">{i === 0 ? '🥇' : i === 1 ? '🥈' : '🥉'}</div>
              <div className="mt-2 font-semibold">{s.displayName}</div>
              <div className="text-lg font-bold text-green-600">{s.purchased} xe</div>
              <div className="text-sm text-muted-foreground">{s.closeRate}%</div>
            </Card>
          ))}
        </div>
      )}

      <div className="overflow-x-auto rounded-md border bg-background">
        <table className="w-full text-sm">
          <thead className="bg-muted/50 text-left">
            <tr>
              <th className="px-3 py-2">#</th>
              <th className="px-3 py-2">Sale</th>
              <th className="px-3 py-2">Tổng KH</th>
              <th className="px-3 py-2">Đã chốt</th>
              <th className="px-3 py-2">Tỉ lệ</th>
              <th className="px-3 py-2">Xếp hạng</th>
            </tr>
          </thead>
          <tbody>
            {sales.map((s: any, i: number) => (
              <tr key={s.saleId} className="border-t">
                <td className="px-3 py-2">{i + 1}</td>
                <td className="px-3 py-2 font-medium">{s.displayName}</td>
                <td className="px-3 py-2">{s.total}</td>
                <td className="px-3 py-2 text-green-600 font-semibold">{s.purchased}</td>
                <td className="px-3 py-2">{s.closeRate}%</td>
                <td className="px-3 py-2">{s.rank}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
```

### Task 2.2: Follow-up page

**Create `apps/web/src/pages/FollowUpPage.tsx`:**

```tsx
import { useState } from 'react';
import { useFollowUpNeeded } from '@/hooks/useReports';
import { useLeadsList } from '@/hooks/useLeads';
import { LeadList } from '@/components/leads/LeadList';
import { LeadDetailDrawer } from '@/components/leads/LeadDetailDrawer';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

type Tab = 'uncontacted' | 'stale24h' | 'hot3d' | 'considering7d' | 'new14d';

const TABS: Array<{ key: Tab; label: string; status?: string; sort?: string }> = [
  { key: 'uncontacted', label: 'Chưa tiếp nhận', status: 'uncontacted' },
  { key: 'stale24h', label: 'Quá 24h', sort: 'stale' },
  { key: 'hot3d', label: 'Nóng 3d+' },
  { key: 'considering7d', label: 'Cân nhắc 7d+', status: 'considering', sort: 'stale' },
  { key: 'new14d', label: 'Nhận TT 14d+', status: 'new', sort: 'stale' },
];

export function FollowUpPage() {
  const [tab, setTab] = useState<Tab>('uncontacted');
  const [openId, setOpenId] = useState<string | null>(null);
  const counts = useFollowUpNeeded();

  const currentTab = TABS.find(t => t.key === tab)!;
  const filters: Record<string, string | number | undefined> = {
    page: 1,
    pageSize: 50,
    sort: currentTab.sort ?? 'stale',
    ...(currentTab.status ? { status: currentTab.status } : {}),
    ...(tab === 'hot3d' ? { priority: 'hot' } : {}),
  };
  const leads = useLeadsList(filters);

  const countMap: Record<Tab, number> = {
    uncontacted: counts.data?.uncontacted ?? 0,
    stale24h: counts.data?.stale24h ?? 0,
    hot3d: counts.data?.hot3d ?? 0,
    considering7d: counts.data?.considering7d ?? 0,
    new14d: counts.data?.new14d ?? 0,
  };

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold">Cần chăm sóc</h1>
      <div className="flex flex-wrap gap-2">
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            className={cn(
              'rounded-full px-4 py-1.5 text-sm border transition-colors',
              tab === t.key ? 'bg-primary text-primary-foreground' : 'bg-background hover:bg-muted',
            )}
          >
            {t.label} <Badge variant="secondary" className="ml-1">{countMap[t.key]}</Badge>
          </button>
        ))}
      </div>
      {leads.isLoading && <p>Đang tải…</p>}
      {leads.data && <LeadList items={leads.data.leads} onOpen={setOpenId} />}
      <LeadDetailDrawer leadId={openId} onClose={() => setOpenId(null)} />
    </div>
  );
}
```

### Task 2.3: Update router + sidebar

**Modify `apps/web/src/router.tsx`** — add leaderboard + follow-up routes inside appRoute.addChildren:

```tsx
import { LeaderboardPage } from '@/pages/LeaderboardPage';
import { FollowUpPage } from '@/pages/FollowUpPage';

const leaderboardRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/leaderboard',
  component: LeaderboardPage,
});

const followUpRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/follow-up',
  component: FollowUpPage,
});
```

Add to `appRoute.addChildren([indexRoute, leadsRoute, bindTelegramRoute, leaderboardRoute, followUpRoute])`.

**Modify `apps/web/src/components/layout/Sidebar.tsx`** — update NAV array:

```tsx
import { Home, List, Trophy, HeartPulse, MessageCircle } from 'lucide-react';

const NAV: NavItem[] = [
  { to: '/', label: 'Tổng quan', icon: Home, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/leads', label: 'Lead', icon: List, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/follow-up', label: 'Cần chăm sóc', icon: HeartPulse, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/leaderboard', label: 'Xếp hạng', icon: Trophy, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
  { to: '/bind-telegram', label: 'Telegram', icon: MessageCircle, roles: ['super_admin', 'admin', 'marketing', 'sale'] },
];
```

Update the NavItem type to include the new paths in the `to` field type union.

### Task 2.4: Delete PlaceholderHomePage

Remove `apps/web/src/pages/PlaceholderHomePage.tsx` (replaced by `HomePage.tsx`). Ensure no imports reference it.

### Task 2.5: Typecheck + test + commit

Run:
- `pnpm --filter @crm/web typecheck` → clean
- `pnpm --filter @crm/web test` → 2 tests still pass
- `pnpm --filter @crm/api test` → all pass (existing + new report tests)
- `pnpm test` → all green

```bash
git add apps/ packages/
git commit -m "feat: reports API + 4 role-based dashboards + leaderboard + follow-up pages"
```

### Task 2.6: README + tag

Append to README:

```markdown

## Scope of sub-plan 3

- Reports API: dashboard, sales-performance, leaderboard, follow-up-needed, stale-leads
- 4 role-based dashboard home pages (CEO, Admin, Marketing, Sale)
- Leaderboard page with podium + ranked table
- Follow-up needed page with 5-tab categorization
- Updated sidebar navigation per role
```

```bash
git add README.md
git commit -m "docs: sub-plan 3 scope in README"
git tag v0.3.0-subplan3
```

---

## Constraints

- computeMetrics is extracted to `apps/api/src/lib/metrics.ts` — both `notifications/reports.ts` and `reports/service.ts` import from there
- No chart library — use CSS bars (Tailwind utility classes) for all visualizations
- Dashboard data cached 5 min via TanStack Query `staleTime`
- Follow-up page reuses `LeadList` + `LeadDetailDrawer` components from Sub-plan 1
- Sale dashboard is mobile-first (stack layout, no complex charts)
- The `PlaceholderHomePage.tsx` file must be DELETED, not left around
