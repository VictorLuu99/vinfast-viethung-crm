# Dashboard Charts — Stats Page Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a new "/stats" page with 4 interactive Recharts charts (2 donuts + 2 horizontal bars) comparing sales and marketing performance, with date preset and branch filters.

**Architecture:** Backend adds 1 new endpoint (marketing-performance) and modifies 1 existing endpoint (sales-performance with dateFrom/dateTo + staleRate). Frontend adds a StatsPage with 4 chart components consuming data via TanStack Query hooks. Filters (date presets + branch dropdown) drive query params.

**Tech Stack:** Hono API, Drizzle ORM, D1/SQLite, React 18, Recharts, TanStack Query/Router, Tailwind CSS, shadcn/ui

**Spec:** `docs/superpowers/specs/2026-04-11-dashboard-charts-design.md`

---

## File Structure

### Backend (apps/api)
- **Modify:** `apps/api/src/modules/reports/repo.ts` — add `salesPerformanceWithDates()` and `marketingPerformance()` queries
- **Modify:** `apps/api/src/modules/reports/service.ts` — add `getMarketingPerformance()`, update `getSalesPerformance()` signature
- **Modify:** `apps/api/src/modules/reports/routes.ts` — add `/marketing-performance` route, update `/sales-performance` route
- **Modify:** `apps/api/src/__tests__/integration/reports.test.ts` — add tests for new/modified endpoints

### Frontend (apps/web)
- **Modify:** `apps/web/package.json` — add `recharts` dependency
- **Modify:** `apps/web/src/hooks/useReports.ts` — add `useMarketingPerformance`, update `useDashboard`/`useSalesPerformance` with date params
- **Modify:** `apps/web/src/router.tsx` — add `/stats` route
- **Modify:** `apps/web/src/components/layout/Sidebar.tsx` — add "Thống kê" nav item
- **Create:** `apps/web/src/pages/StatsPage.tsx` — main page with filters + KPI cards + chart grid
- **Create:** `apps/web/src/components/stats/LeadsBySaleChart.tsx` — donut chart
- **Create:** `apps/web/src/components/stats/CloseRateChart.tsx` — horizontal bar chart
- **Create:** `apps/web/src/components/stats/CareQualityChart.tsx` — horizontal bar chart
- **Create:** `apps/web/src/components/stats/LeadsByMarketingChart.tsx` — donut chart

---

## Task 1: Add dateFrom/dateTo to sales-performance API

**Files:**
- Modify: `apps/api/src/modules/reports/routes.ts:35-41`
- Modify: `apps/api/src/modules/reports/service.ts:78-86`
- Modify: `apps/api/src/modules/reports/repo.ts:47-109`
- Test: `apps/api/src/__tests__/integration/reports.test.ts`

- [ ] **Step 1: Write failing test for dateFrom/dateTo on sales-performance**

Add to `apps/api/src/__tests__/integration/reports.test.ts`:

```typescript
it('GET /reports/sales-performance accepts dateFrom/dateTo', async () => {
  const { app, env, seeds } = await setupTestApp();
  const now = Date.now();
  const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
  const res = await authedFetch(
    app, env, seeds.superAdmin.id,
    `/api/v1/reports/sales-performance?dateFrom=${monthAgo}&dateTo=${now}`,
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { sales: any[] };
  expect(body.sales).toBeInstanceOf(Array);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @crm/api test -- --reporter=verbose -t "accepts dateFrom"`
Expected: FAIL (route doesn't parse dateFrom/dateTo yet — but may pass since params are just ignored. Verify the route change is needed by checking current behavior.)

- [ ] **Step 3: Update route to parse dateFrom/dateTo**

In `apps/api/src/modules/reports/routes.ts`, replace the sales-performance route (lines 35-41):

```typescript
const salesPerfQuery = z.object({
  branchId: z.string().optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
});

reportsRoutes.get('/sales-performance', async (c) => {
  const actor = getUser(c as any);
  const query = salesPerfQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await getSalesPerformance(db, actor, query);
  return c.json({ sales: data });
});
```

- [ ] **Step 4: Update service to pass dates through**

In `apps/api/src/modules/reports/service.ts`, update `getSalesPerformance`:

```typescript
export async function getSalesPerformance(
  db: AppDb,
  actor: AuthedUser,
  query: { branchId?: string; dateFrom?: number; dateTo?: number },
) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor, query.branchId);
  return repo.salesPerformance(branchId, query.dateFrom, query.dateTo);
}
```

- [ ] **Step 5: Update repo to filter by date range**

In `apps/api/src/modules/reports/repo.ts`, update `salesPerformance` method signature and add date filtering:

```typescript
async salesPerformance(branchId?: string, dateFrom?: number, dateTo?: number) {
  const conditions = [];
  if (branchId) conditions.push(eq(leads.branchId, branchId));
  if (dateFrom) conditions.push(sql`${leads.createdAt} >= ${dateFrom}`);
  if (dateTo) conditions.push(sql`${leads.createdAt} <= ${dateTo}`);
  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const rows = await db
    .select({
      // ... same select fields as current ...
    })
    .from(leads)
    .where(where)
    .groupBy(leads.assignedSaleId);

  // ... rest of enrichment logic unchanged ...
}
```

- [ ] **Step 6: Run test to verify it passes**

Run: `pnpm --filter @crm/api test -- --reporter=verbose -t "sales-performance"`
Expected: All sales-performance tests PASS

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/reports/routes.ts apps/api/src/modules/reports/service.ts apps/api/src/modules/reports/repo.ts apps/api/src/__tests__/integration/reports.test.ts
git commit -m "feat(api): add dateFrom/dateTo params to sales-performance endpoint"
```

---

## Task 2: Add staleRate to sales-performance response

**Files:**
- Modify: `apps/api/src/modules/reports/repo.ts` — add stale lead counting
- Test: `apps/api/src/__tests__/integration/reports.test.ts`

- [ ] **Step 1: Write failing test for staleRate field**

Add to `reports.test.ts`:

```typescript
it('GET /reports/sales-performance includes staleRate', async () => {
  const { app, env, seeds } = await setupTestApp();
  const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/sales-performance');
  expect(res.status).toBe(200);
  const body = (await res.json()) as { sales: any[] };
  if (body.sales.length > 0) {
    expect(body.sales[0]).toHaveProperty('staleRate');
    expect(typeof body.sales[0].staleRate).toBe('number');
  }
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @crm/api test -- --reporter=verbose -t "staleRate"`
Expected: FAIL — `staleRate` not present in response

- [ ] **Step 3: Add staleRate calculation to repo**

In `apps/api/src/modules/reports/repo.ts`, inside the `salesPerformance` method's enrichment loop, after computing `noteRate`, add a subquery to count stale leads per sale:

```typescript
// After the existing enrichment, add stale count query
import { leadActivities } from '@crm/db';

// Inside enrichment loop, after noteRate calculation:
const staleCount = await db
  .select({ c: sql<number>`COUNT(*)` })
  .from(leads)
  .where(and(
    eq(leads.assignedSaleId, row.saleId!),
    sql`${leads.status} NOT IN ('purchased','lost')`,
    sql`${leads.lastStatusAt} < ${Date.now() - DAY_MS}`,
    ...(branchId ? [eq(leads.branchId, branchId)] : []),
  ));
const staleRate = total > 0
  ? parseFloat(((Number(staleCount[0]?.c ?? 0) / total) * 100).toFixed(1))
  : 0;

// Add to enriched.push: staleRate,
```

- [ ] **Step 4: Run test to verify it passes**

Run: `pnpm --filter @crm/api test -- --reporter=verbose -t "staleRate"`
Expected: PASS

- [ ] **Step 5: Run all reports tests**

Run: `pnpm --filter @crm/api test -- --reporter=verbose -t "reports"`
Expected: All PASS

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/reports/repo.ts apps/api/src/__tests__/integration/reports.test.ts
git commit -m "feat(api): add staleRate field to sales-performance response"
```

---

## Task 3: Add marketing-performance endpoint

**Files:**
- Modify: `apps/api/src/modules/reports/repo.ts` — add `marketingPerformance()` query
- Modify: `apps/api/src/modules/reports/service.ts` — add `getMarketingPerformance()`
- Modify: `apps/api/src/modules/reports/routes.ts` — add route
- Test: `apps/api/src/__tests__/integration/reports.test.ts`

- [ ] **Step 1: Write failing test**

Add to `reports.test.ts`:

```typescript
it('GET /reports/marketing-performance returns MKT lead counts', async () => {
  const { app, env, seeds } = await setupTestApp();
  const res = await authedFetch(app, env, seeds.superAdmin.id, '/api/v1/reports/marketing-performance');
  expect(res.status).toBe(200);
  const body = (await res.json()) as { data: any[] };
  expect(body.data).toBeInstanceOf(Array);
  // Seed has 1 marketing user who created 1 lead
  if (body.data.length > 0) {
    expect(body.data[0]).toHaveProperty('userId');
    expect(body.data[0]).toHaveProperty('displayName');
    expect(body.data[0]).toHaveProperty('totalLeads');
    expect(typeof body.data[0].totalLeads).toBe('number');
  }
});

it('GET /reports/marketing-performance accepts dateFrom/dateTo', async () => {
  const { app, env, seeds } = await setupTestApp();
  const now = Date.now();
  const monthAgo = now - 30 * 24 * 60 * 60 * 1000;
  const res = await authedFetch(
    app, env, seeds.superAdmin.id,
    `/api/v1/reports/marketing-performance?dateFrom=${monthAgo}&dateTo=${now}`,
  );
  expect(res.status).toBe(200);
  const body = (await res.json()) as { data: any[] };
  expect(body.data).toBeInstanceOf(Array);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `pnpm --filter @crm/api test -- --reporter=verbose -t "marketing-performance"`
Expected: FAIL — 404

- [ ] **Step 3: Add repo method**

In `apps/api/src/modules/reports/repo.ts`, add method to the returned object:

```typescript
async marketingPerformance(branchId?: string, dateFrom?: number, dateTo?: number) {
  const conditions = [];
  if (branchId) conditions.push(eq(leads.branchId, branchId));
  if (dateFrom) conditions.push(sql`${leads.createdAt} >= ${dateFrom}`);
  if (dateTo) conditions.push(sql`${leads.createdAt} <= ${dateTo}`);

  // Get all marketing users
  const mktUsers = await db.select().from(users).where(eq(users.role, 'marketing'));
  if (mktUsers.length === 0) return [];

  const results = [];
  for (const mkt of mktUsers) {
    const mktConditions = [...conditions, eq(leads.createdBy, mkt.id)];
    const where = mktConditions.length > 1 ? and(...mktConditions) : mktConditions[0];
    const [row] = await db
      .select({ count: sql<number>`COUNT(*)`.as('count') })
      .from(leads)
      .where(where);
    results.push({
      userId: mkt.id,
      displayName: mkt.displayName,
      totalLeads: Number(row?.count ?? 0),
    });
  }

  return results.sort((a, b) => b.totalLeads - a.totalLeads);
},
```

- [ ] **Step 4: Add service function**

In `apps/api/src/modules/reports/service.ts`:

```typescript
export async function getMarketingPerformance(
  db: AppDb,
  actor: AuthedUser,
  query: { branchId?: string; dateFrom?: number; dateTo?: number },
) {
  const repo = createReportsRepo(db);
  const branchId = scopeBranch(actor, query.branchId);
  return repo.marketingPerformance(branchId, query.dateFrom, query.dateTo);
}
```

- [ ] **Step 5: Add route**

In `apps/api/src/modules/reports/routes.ts`, add import and route:

```typescript
// Add to imports:
import { getMarketingPerformance } from './service.js';

// Add route (reuse dashboardQuery schema since same params):
reportsRoutes.get('/marketing-performance', async (c) => {
  const actor = getUser(c as any);
  const query = dashboardQuery.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const db = createDb(c.env.DB);
  const data = await getMarketingPerformance(db, actor, query);
  return c.json({ data });
});
```

- [ ] **Step 6: Run test to verify it passes**

Run: `pnpm --filter @crm/api test -- --reporter=verbose -t "marketing-performance"`
Expected: PASS

- [ ] **Step 7: Run all reports tests**

Run: `pnpm --filter @crm/api test -- --reporter=verbose -t "reports"`
Expected: All PASS

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/reports/repo.ts apps/api/src/modules/reports/service.ts apps/api/src/modules/reports/routes.ts apps/api/src/__tests__/integration/reports.test.ts
git commit -m "feat(api): add marketing-performance endpoint"
```

---

## Task 4: Install Recharts + update frontend hooks

**Files:**
- Modify: `apps/web/package.json` — add recharts
- Modify: `apps/web/src/hooks/useReports.ts` — update hooks with date params + add new hook

- [ ] **Step 1: Install recharts**

```bash
pnpm --filter @crm/web add recharts
```

- [ ] **Step 2: Update useReports.ts hooks**

Replace `apps/web/src/hooks/useReports.ts` with:

```typescript
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface DateParams {
  branchId?: string;
  dateFrom?: number;
  dateTo?: number;
}

export function useDashboard(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'dashboard', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<any>(`/reports/dashboard?${qp.toString()}`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSalesPerformance(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'sales-performance', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<{ sales: any[] }>(`/reports/sales-performance?${qp.toString()}`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useMarketingPerformance(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'marketing-performance', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<{ data: Array<{ userId: string; displayName: string; totalLeads: number }> }>('/reports/marketing-performance?' + qp.toString()),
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
    staleTime: 60 * 1000,
  });
}
```

- [ ] **Step 3: Verify existing dashboard pages still work**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS — the updated hooks are backward compatible (params remain optional)

- [ ] **Step 4: Commit**

```bash
git add apps/web/package.json pnpm-lock.yaml apps/web/src/hooks/useReports.ts
git commit -m "feat(web): install recharts, update report hooks with date params"
```

---

## Task 5: Add /stats route + sidebar nav

**Files:**
- Modify: `apps/web/src/router.tsx` — add stats route
- Modify: `apps/web/src/components/layout/Sidebar.tsx` — add nav item
- Create: `apps/web/src/pages/StatsPage.tsx` — stub page

- [ ] **Step 1: Create stub StatsPage**

Create `apps/web/src/pages/StatsPage.tsx`:

```tsx
export function StatsPage() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Thống kê</h1>
      <p className="text-muted-foreground">Đang xây dựng...</p>
    </div>
  );
}
```

- [ ] **Step 2: Add route in router.tsx**

In `apps/web/src/router.tsx`:

```typescript
// Add import at top:
import { StatsPage } from '@/pages/StatsPage';

// Add route after followUpRoute:
const statsRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/stats',
  component: StatsPage,
});

// Add to routeTree children array:
// appRoute.addChildren([..., statsRoute, ...])
```

- [ ] **Step 3: Add sidebar nav item**

In `apps/web/src/components/layout/Sidebar.tsx`:

```typescript
// Add BarChart3 to the lucide-react import:
import { ..., BarChart3 } from 'lucide-react';

// Update NavItem 'to' union type — add '/stats':
interface NavItem {
  to:
    | '/'
    | '/leads'
    | '/follow-up'
    | '/leaderboard'
    | '/stats'
    | '/bind-telegram'
    | '/admin/users'
    | '/admin/branches'
    | '/admin/settings'
    | '/admin/vehicle-models'
    | '/guide';
  // ... rest unchanged
}

// Add to NAV array after the leaderboard entry:
{
  to: '/stats',
  label: 'Thống kê',
  icon: BarChart3,
  roles: ['super_admin', 'admin', 'marketing', 'sale'],
  group: 'main',
},
```

- [ ] **Step 4: Verify typecheck**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/pages/StatsPage.tsx apps/web/src/router.tsx apps/web/src/components/layout/Sidebar.tsx
git commit -m "feat(web): add /stats route and sidebar navigation"
```

---

## Task 6: Build StatsPage with filters + KPI cards

**Files:**
- Modify: `apps/web/src/pages/StatsPage.tsx` — full page implementation

- [ ] **Step 1: Implement StatsPage with filters and KPI cards**

Replace `apps/web/src/pages/StatsPage.tsx` with full implementation:

```tsx
import { useState, useMemo } from 'react';
import { useDashboard, useSalesPerformance, useMarketingPerformance } from '@/hooks/useReports';
import { useAuth } from '@/hooks/useAuth';
import { api } from '@/lib/api';
import { useQuery } from '@tanstack/react-query';
import { LeadsBySaleChart } from '@/components/stats/LeadsBySaleChart';
import { CloseRateChart } from '@/components/stats/CloseRateChart';
import { CareQualityChart } from '@/components/stats/CareQualityChart';
import { LeadsByMarketingChart } from '@/components/stats/LeadsByMarketingChart';

type Preset = 'week' | 'month' | 'quarter' | 'year';

function getDateRange(preset: Preset): { dateFrom: number; dateTo: number } {
  const now = new Date();
  const dateTo = Date.now();
  let dateFrom: number;

  switch (preset) {
    case 'week': {
      const day = now.getDay();
      const diff = day === 0 ? 6 : day - 1; // Monday = start
      const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - diff);
      dateFrom = monday.getTime();
      break;
    }
    case 'month':
      dateFrom = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
      break;
    case 'quarter': {
      const qMonth = Math.floor(now.getMonth() / 3) * 3;
      dateFrom = new Date(now.getFullYear(), qMonth, 1).getTime();
      break;
    }
    case 'year':
      dateFrom = new Date(now.getFullYear(), 0, 1).getTime();
      break;
  }

  return { dateFrom, dateTo };
}

const PRESETS: { key: Preset; label: string }[] = [
  { key: 'week', label: 'Tuần này' },
  { key: 'month', label: 'Tháng này' },
  { key: 'quarter', label: 'Quý này' },
  { key: 'year', label: 'Năm nay' },
];

export function StatsPage() {
  const { user } = useAuth();
  const [preset, setPreset] = useState<Preset>('month');
  const [branchId, setBranchId] = useState<string | undefined>();
  const { dateFrom, dateTo } = useMemo(() => getDateRange(preset), [preset]);

  const canFilterBranch = user?.role === 'super_admin' || user?.role === 'marketing';

  const branches = useQuery({
    queryKey: ['branches'],
    queryFn: () => api.get<{ branches: Array<{ id: string; code: string; name: string }> }>('/branches'),
    enabled: canFilterBranch,
  });

  const params = { branchId, dateFrom, dateTo };
  const dashboard = useDashboard(params);
  const salesPerf = useSalesPerformance(params);
  const mktPerf = useMarketingPerformance(params);

  const isLoading = dashboard.isLoading || salesPerf.isLoading || mktPerf.isLoading;

  // Compute average care score from sales data
  const avgCareScore = useMemo(() => {
    const sales = salesPerf.data?.sales ?? [];
    if (sales.length === 0) return 0;
    const total = sales.reduce((sum: number, s: any) => {
      const care = ((s.noteRate ?? 0) + (100 - (s.staleRate ?? 0))) / 2;
      return sum + care;
    }, 0);
    return parseFloat((total / sales.length).toFixed(1));
  }, [salesPerf.data]);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-bold">Thống kê</h1>

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-lg border bg-card p-1">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => setPreset(p.key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                preset === p.key
                  ? 'bg-primary text-primary-foreground'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        {canFilterBranch && (
          <select
            value={branchId ?? ''}
            onChange={(e) => setBranchId(e.target.value || undefined)}
            className="rounded-lg border bg-card px-3 py-2 text-sm"
          >
            <option value="">Tất cả chi nhánh</option>
            {(branches.data?.branches ?? []).map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
        )}
      </div>

      {/* KPI Cards */}
      <div className="flex gap-4 overflow-x-auto pb-2">
        {[
          { label: 'Tổng Lead', value: dashboard.data?.totals?.totalLeads ?? 0, color: 'text-blue-500' },
          { label: 'Tỷ lệ chốt TB', value: `${dashboard.data?.totals?.closeRate ?? 0}%`, color: 'text-green-500' },
          { label: 'Chăm tốt TB', value: `${avgCareScore}%`, color: 'text-amber-500' },
        ].map((kpi) => (
          <div key={kpi.label} className="min-w-[140px] rounded-xl border bg-card p-4 text-center">
            <div className="text-xs font-medium text-muted-foreground uppercase tracking-wide">{kpi.label}</div>
            <div className={`mt-1 text-2xl font-bold ${kpi.color}`}>
              {isLoading ? '—' : kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Charts Grid */}
      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 text-sm font-semibold text-blue-500">Lead theo Sale</h3>
          <LeadsBySaleChart data={salesPerf.data?.sales ?? []} isLoading={isLoading} />
        </div>
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 text-sm font-semibold text-green-500">Tỷ lệ chốt</h3>
          <CloseRateChart data={salesPerf.data?.sales ?? []} isLoading={isLoading} />
        </div>
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 text-sm font-semibold text-purple-500">Lead theo Marketing</h3>
          <LeadsByMarketingChart data={mktPerf.data?.data ?? []} isLoading={isLoading} />
        </div>
        <div className="rounded-xl border bg-card p-4">
          <h3 className="mb-4 text-sm font-semibold text-amber-500">Chăm khách tốt</h3>
          <CareQualityChart data={salesPerf.data?.sales ?? []} isLoading={isLoading} />
        </div>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Create empty chart component stubs**

Create 4 stub files so typecheck passes. Each in `apps/web/src/components/stats/`:

`LeadsBySaleChart.tsx`:
```tsx
export function LeadsBySaleChart({ data, isLoading }: { data: any[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;
  return <div className="h-64">Chart placeholder</div>;
}
```

`CloseRateChart.tsx`:
```tsx
export function CloseRateChart({ data, isLoading }: { data: any[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;
  return <div className="h-64">Chart placeholder</div>;
}
```

`CareQualityChart.tsx`:
```tsx
export function CareQualityChart({ data, isLoading }: { data: any[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;
  return <div className="h-64">Chart placeholder</div>;
}
```

`LeadsByMarketingChart.tsx`:
```tsx
export function LeadsByMarketingChart({ data, isLoading }: { data: any[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;
  return <div className="h-64">Chart placeholder</div>;
}
```

- [ ] **Step 3: Typecheck**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/pages/StatsPage.tsx apps/web/src/components/stats/
git commit -m "feat(web): implement StatsPage with filters, KPI cards, and chart stubs"
```

---

## Task 7: Implement LeadsBySaleChart (donut)

**Files:**
- Modify: `apps/web/src/components/stats/LeadsBySaleChart.tsx`

- [ ] **Step 1: Implement donut chart**

Replace `apps/web/src/components/stats/LeadsBySaleChart.tsx`:

```tsx
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const COLORS = ['#3b82f6', '#60a5fa', '#93c5fd', '#bfdbfe', '#dbeafe', '#2563eb', '#1d4ed8'];

interface SaleData {
  displayName: string;
  total: number;
}

export function LeadsBySaleChart({ data, isLoading }: { data: SaleData[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  const chartData = data
    .filter((s) => s.total > 0)
    .map((s) => ({ name: s.displayName, value: s.total }));

  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          paddingAngle={2}
          dataKey="value"
          label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
          labelLine={false}
        >
          {chartData.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(value: number) => [`${value} lead`, 'Số lượng']} />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/stats/LeadsBySaleChart.tsx
git commit -m "feat(web): implement LeadsBySaleChart donut component"
```

---

## Task 8: Implement CloseRateChart (horizontal bar)

**Files:**
- Modify: `apps/web/src/components/stats/CloseRateChart.tsx`

- [ ] **Step 1: Implement horizontal bar chart**

Replace `apps/web/src/components/stats/CloseRateChart.tsx`:

```tsx
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

interface SaleData {
  displayName: string;
  closeRate: number;
}

export function CloseRateChart({ data, isLoading }: { data: SaleData[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  const chartData = [...data]
    .sort((a, b) => b.closeRate - a.closeRate)
    .map((s) => ({ name: s.displayName, value: s.closeRate }));

  return (
    <ResponsiveContainer width="100%" height={Math.max(200, chartData.length * 40 + 40)}>
      <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 40 }}>
        <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(value: number) => [`${value}%`, 'Tỷ lệ chốt']} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} label={{ position: 'right', formatter: (v: number) => `${v}%`, fontSize: 12 }}>
          {chartData.map((_, i) => (
            <Cell key={i} fill={i === 0 ? '#059669' : '#10b981'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/stats/CloseRateChart.tsx
git commit -m "feat(web): implement CloseRateChart horizontal bar component"
```

---

## Task 9: Implement CareQualityChart (horizontal bar)

**Files:**
- Modify: `apps/web/src/components/stats/CareQualityChart.tsx`

- [ ] **Step 1: Implement care quality chart**

Replace `apps/web/src/components/stats/CareQualityChart.tsx`:

```tsx
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, Cell } from 'recharts';

interface SaleData {
  displayName: string;
  noteRate: number;
  staleRate: number;
}

export function CareQualityChart({ data, isLoading }: { data: SaleData[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  const chartData = data
    .map((s) => ({
      name: s.displayName,
      value: parseFloat((((s.noteRate ?? 0) + (100 - (s.staleRate ?? 0))) / 2).toFixed(1)),
    }))
    .sort((a, b) => b.value - a.value);

  return (
    <ResponsiveContainer width="100%" height={Math.max(200, chartData.length * 40 + 40)}>
      <BarChart data={chartData} layout="vertical" margin={{ left: 0, right: 40 }}>
        <XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} />
        <YAxis type="category" dataKey="name" width={80} tick={{ fontSize: 12 }} />
        <Tooltip formatter={(value: number) => [`${value}%`, 'Chăm khách']} />
        <Bar dataKey="value" radius={[0, 4, 4, 0]} label={{ position: 'right', formatter: (v: number) => `${v}%`, fontSize: 12 }}>
          {chartData.map((_, i) => (
            <Cell key={i} fill={i === 0 ? '#d97706' : '#f59e0b'} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/stats/CareQualityChart.tsx
git commit -m "feat(web): implement CareQualityChart horizontal bar component"
```

---

## Task 10: Implement LeadsByMarketingChart (donut)

**Files:**
- Modify: `apps/web/src/components/stats/LeadsByMarketingChart.tsx`

- [ ] **Step 1: Implement donut chart**

Replace `apps/web/src/components/stats/LeadsByMarketingChart.tsx`:

```tsx
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from 'recharts';

const COLORS = ['#a855f7', '#c084fc', '#d8b4fe', '#e9d5ff', '#f3e8ff', '#9333ea', '#7e22ce'];

interface MktData {
  displayName: string;
  totalLeads: number;
}

export function LeadsByMarketingChart({ data, isLoading }: { data: MktData[]; isLoading: boolean }) {
  if (isLoading) return <div className="h-64 animate-pulse rounded bg-muted" />;
  if (data.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  const chartData = data
    .filter((m) => m.totalLeads > 0)
    .map((m) => ({ name: m.displayName, value: m.totalLeads }));

  if (chartData.length === 0) return <p className="py-8 text-center text-muted-foreground">Không có dữ liệu</p>;

  return (
    <ResponsiveContainer width="100%" height={280}>
      <PieChart>
        <Pie
          data={chartData}
          cx="50%"
          cy="50%"
          innerRadius={60}
          outerRadius={100}
          paddingAngle={2}
          dataKey="value"
          label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
          labelLine={false}
        >
          {chartData.map((_, i) => (
            <Cell key={i} fill={COLORS[i % COLORS.length]} />
          ))}
        </Pie>
        <Tooltip formatter={(value: number) => [`${value} lead`, 'Số lượng']} />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  );
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/stats/LeadsByMarketingChart.tsx
git commit -m "feat(web): implement LeadsByMarketingChart donut component"
```

---

## Task 11: Visual QA — start dev server and verify

- [ ] **Step 1: Start dev servers**

Run: `pnpm dev`
This starts API on port 8787 and Web on port 5173.

- [ ] **Step 2: Open browser and navigate to /stats**

Open http://localhost:5173/stats. Verify:
- Date preset buttons render, "Tháng này" is active by default
- Branch dropdown appears only for super_admin/marketing
- KPI cards show data (Tổng Lead, Tỷ lệ chốt TB, Chăm tốt TB)
- 4 charts render with data from seeded DB
- Switching date presets re-fetches and updates charts
- Mobile view: charts stack vertically, KPI cards scroll horizontally
- Sidebar shows "Thống kê" nav item with BarChart3 icon

- [ ] **Step 3: Fix any visual issues found**

Address layout, spacing, or data display issues.

- [ ] **Step 4: Run full test suite + typecheck**

```bash
pnpm typecheck && pnpm lint && pnpm test
```
Expected: All PASS

- [ ] **Step 5: Final commit if any fixes**

```bash
git add -A
git commit -m "fix(web): visual polish for stats page charts"
```
