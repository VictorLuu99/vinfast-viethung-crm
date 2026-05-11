# C3 — Workspace Plan

> No commits.

**Spec:** [docs/superpowers/specs/2026-05-08-c3-workspace-design.md](../specs/2026-05-08-c3-workspace-design.md)

---

## Tasks

### TC3-1: Backend — workspace summary endpoint
- In `apps/api/src/modules/reports/`:
  - Add `getWorkspaceSummaryService(deps, opts)` in `service.ts` (or new file `workspace.ts`). Issue parallel queries via `Promise.all`:
    - Tasks today counts (group by status).
    - Active leads counts (status in 'uncontacted','contacted','test_drive','negotiation' grouped).
    - Pending quotes count (status='sent' AND validUntil>now).
    - Processing orders counts (status='draft' / 'deposited').
    - Monthly KPI: orders WHERE status='delivered' AND deliveredAt BETWEEN monthStart AND monthEnd → COUNT, SUM(finalPrice).
    - Low stock (admin+ only): inventory WHERE quantity ≤ 3 LIMIT 10, JOIN item names.
  - Apply scope: sale → assignedSaleId/createdBy=actor.id; admin → branchId=actor.branchId; super_admin/marketing → no scope.
- Add route `GET /api/v1/reports/workspace-summary` in reports/routes.ts.
- Test (1 file `workspace-summary.test.ts`, 3 tests): sale scope, admin scope (with low-stock), super_admin all.

### TC3-2: FE — WorkspacePage
- Create `apps/web/src/hooks/useWorkspaceSummary.ts` with single query.
- Create `apps/web/src/pages/WorkspacePage.tsx` per spec layout (grid cards). Use shadcn Card + Tailwind.
- Loading skeleton via `<Skeleton>` if available, else simple animate-pulse divs.
- Quick action buttons: link to existing pages (use TanStack Router Link).

### TC3-3: HomePage swap + dashboard route
- Replace `apps/web/src/pages/HomePage.tsx` body with `<WorkspacePage />` (or move WorkspacePage logic into HomePage).
- Create `apps/web/src/pages/DashboardPage.tsx` containing the role-switch logic (CEO/Admin/Marketing/Sale dashboards) — copy from old HomePage.
- Add route `/dashboard` in router.tsx. All roles can access.
- Sidebar: add "Báo cáo" entry → `/dashboard` in `reports` group (or main group near "Thống kê").

### TC3-4: Verify
- `pnpm typecheck`
- `pnpm --filter @crm/api test` — was 320, expect ~323+.
- `pnpm --filter @crm/web build`.

---

## Done criteria
- 1 new endpoint + 3 tests.
- HomePage = workspace; old dashboards behind /dashboard.
- Tests pass; no commits.
