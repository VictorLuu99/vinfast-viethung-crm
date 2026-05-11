# D2 — Reports Extended Plan

> No commits.

**Spec:** [docs/superpowers/specs/2026-05-08-d2-reports-extended-design.md](../specs/2026-05-08-d2-reports-extended-design.md)

---

## Tasks

### TD2-1: Backend — 4 new endpoints
Extend `apps/api/src/modules/reports/`:
- New file `extended.ts` with 4 services: `revenueReportService`, `inventoryTurnoverService`, `salePerformanceService`, `tradeInReportService`. Each uses parallel/grouped queries on existing tables.
- Routes added to `apps/api/src/modules/reports/routes.ts`. Use `requireRole` to forbid sale on inventory-turnover (`requireRole('super_admin','admin','marketing')`); other endpoints all roles with backend scope.

Implementation notes:
- Revenue groupBy=day → `floor(deliveredAt/86400000) AS dayBucket`.
- Use `db.select(...).from(orders).where(...).groupBy(<scopeField>)` then JOIN user/branch/model info in JS afterwards (avoid complex SQL joins in Drizzle).
- Sale-performance: 1 query for leads, 1 for quotes, 1 for orders, 1 for delivered orders. Group by saleId. Merge in JS.

### TD2-2: Tests
`apps/api/src/modules/reports/__tests__/`:
- `revenue.test.ts` (3 tests).
- `inventory-turnover.test.ts` (2 tests).
- `sale-performance.test.ts` (2 tests).
- `trade-in.test.ts` (2 tests).

### TD2-3: Shared schemas (optional)
Define query param zod schemas if not already present. Probably reuse `z.object({ dateFrom: z.coerce.number(), dateTo: z.coerce.number(), ... })` inline in routes.

### TD2-4: FE — CSV util + ReportsPage
- `apps/web/src/lib/csv.ts`: downloadCSV helper per spec.
- `apps/web/src/hooks/useReports.ts`: add hooks for 4 new endpoints (useRevenueReport, useInventoryTurnover, useSalePerformance, useTradeInReport). Keep existing reports hooks intact.
- `apps/web/src/pages/ReportsPage.tsx`: tab strip + filter bar + 4 tab contents per spec. Use recharts (already installed) for bar charts. shadcn Tabs if available. Each tab: chart (where applicable) + table + CSV button. Loading states.
- Wire `/reports` route in router.tsx (rename if /reports already used by something).
- Sidebar: "Báo cáo chi tiết" entry group `reports`, icon `FileBarChart` (lucide). Roles: super_admin, admin, sale.

### TD2-5: Verify
- `pnpm typecheck`
- `pnpm --filter @crm/api test` — was 331, expect ~340+.
- `pnpm --filter @crm/web build`.

---

## Done criteria
- 4 new report endpoints + 9 tests.
- ReportsPage with 4 tabs + CSV export.
- Tests pass; no commits.
