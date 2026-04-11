# Dashboard Charts — Stats Page Design

## Overview

Add a new "Thống kê" (Stats) page accessible to all authenticated users, showing 4 interactive charts comparing sales and marketing performance. Uses Recharts library with a Hybrid layout (KPI summary cards + 2x2 chart grid).

## Scope

This spec covers only the Dashboard Charts feature. A separate spec will cover the remaining features (Lead source CRUD, filters, pagination, reassign, export, customer history, follow-up reminders).

## Route & Navigation

- **Route:** `/stats`
- **Sidebar entry:** Icon `BarChart3` (lucide), label "Thống kê"
- **Access:** All authenticated roles (super_admin, admin, marketing, sale)
- **File:** `apps/web/src/pages/StatsPage.tsx`

## Page Layout

```
┌──────────────────────────────────────────────┐
│  [Tuần này] [Tháng này*] [Quý này] [Năm nay]│  ← Date preset toggle
│  [Chi nhánh: Tất cả ▾]                       │  ← Branch filter (super_admin/MKT only)
├──────────┬──────────┬────────────────────────┤
│ Tổng Lead│ Chốt TB %│ Chăm tốt TB %         │  ← KPI summary cards
├──────────┴──────────┴────────────────────────┤
│ 🍩 Lead theo Sale   │ 📊 Tỷ lệ chốt         │  ← Row 1
│ 🍩 Lead theo MKT    │ 📊 Chăm khách tốt      │  ← Row 2
└──────────────────────────────────────────────┘
```

**Mobile:** Grid collapses to single column. KPI cards scroll horizontally.

## API

### Existing endpoints

- `GET /reports/dashboard?branchId&dateFrom&dateTo` — response: `{ data: { totals, statusDistribution, sourceDistribution, branchComparison, followUp } }`. Used for KPI cards (`totals.totalLeads`, `totals.closeRate`).
- `GET /reports/sales-performance?branchId` — response: `{ data: { sales: [{ saleId, displayName, branchId, total, purchased, closeRate, noteRate, ... }] } }`. `noteRate` = % of leads where the sale has added at least one note.

### New endpoint

**`GET /reports/marketing-performance?branchId&dateFrom&dateTo`**

Query `leads` table grouped by `createdBy` where creator's role = `marketing`. Respects branch scoping and date filters.

Response:
```json
{
  "data": [
    { "userId": "01J...", "displayName": "Lan", "totalLeads": 52 }
  ]
}
```

**Location:** `apps/api/src/modules/reports/routes.ts` (add route), `apps/api/src/modules/reports/repo.ts` (add query), `apps/api/src/modules/reports/service.ts` (add logic).

### Modifications to existing endpoints

**`GET /reports/sales-performance`** — two changes:

1. **Add `dateFrom`/`dateTo` query params.** The route currently only reads `branchId`. Add `dateFrom` and `dateTo` parsing to the route, pass through to service/repo to filter leads by `createdAt` within the date range.

2. **Add `staleRate` field** to each sale's response object. `staleRate` = (number of leads whose latest `lead_activities` entry is older than 24h from now) / total leads * 100. This is always calculated relative to current time (not the date range), because it measures current engagement quality.

**`useDashboard` hook** — currently accepts `branchId` only. Add `dateFrom`/`dateTo` params to match the API it already calls.

**`useSalesPerformance` hook** — add `dateFrom`/`dateTo` params.

## Charts

### Library

`recharts` (^2.15) — add to `apps/web/package.json` as production dependency. Run `pnpm install` from monorepo root.

### Components

All in `apps/web/src/components/stats/`:

| Component | Chart Type | Data Source | Color | Display |
|-----------|-----------|-------------|-------|---------|
| `LeadsBySaleChart.tsx` | Recharts `PieChart` (donut) | sales-performance `total` | Blue (#3b82f6 palette) | Donut with legend: name + % + count |
| `CloseRateChart.tsx` | Recharts `BarChart` (horizontal) | sales-performance `closeRate` | Green (#10b981 palette) | Sorted high→low, label % |
| `CareQualityChart.tsx` | Recharts `BarChart` (horizontal) | sales-performance `careScore` = avg(`noteRate`, 100 - `staleRate`) computed in frontend | Amber (#f59e0b palette) | Sorted high→low, label % |
| `LeadsByMarketingChart.tsx` | Recharts `PieChart` (donut) | marketing-performance `totalLeads` | Purple (#a855f7 palette) | Donut with legend: name + % + count |

### Shared behavior

- Tooltip on hover showing detailed values
- Responsive: charts resize with container
- Empty state when no data available
- Consistent color palette per chart theme

## Filters

### Date presets

4 toggle buttons (single active selection):

| Label | dateFrom | dateTo |
|-------|----------|--------|
| Tuần này | Monday of current week | now |
| Tháng này (default) | 1st of current month | now |
| Quý này | Start of current quarter | now |
| Năm nay | Jan 1 of current year | now |

Selecting a preset re-fetches all 3 API calls with updated `dateFrom`/`dateTo`. State is local to component. All date values are ms-epoch integers (consistent with DB schema).

### Branch filter

- shadcn `Select` component
- Visible only for `super_admin` and `marketing` roles
- Options: "Tất cả" (default, no branchId param) + 6 branch names
- `admin` and `sale` roles: no dropdown shown, API auto-scopes to their branch

## Loading & Error States

- Skeleton placeholders for KPI cards and chart areas while fetching
- Standard error handling via existing `ApiError` pattern

## Hooks

New hook in `apps/web/src/hooks/useReports.ts`:

- `useMarketingPerformance(branchId?, dateFrom?, dateTo?)` — calls `GET /reports/marketing-performance`

Existing hooks to update:
- `useDashboard(branchId?, dateFrom?, dateTo?)` — add dateFrom/dateTo params (API already supports them)
- `useSalesPerformance(branchId?, dateFrom?, dateTo?)` — add dateFrom/dateTo params (API route also needs updating)

**Query keys** must include `dateFrom`, `dateTo`, and `branchId` so TanStack Query refetches when filters change. Example: `['sales-performance', branchId, dateFrom, dateTo]`.

### Route registration

Add `/stats` route to TanStack Router route tree in `apps/web/src/routeTree.gen.ts` (auto-generated) by creating `apps/web/src/routes/stats.tsx` (or equivalent file-based route).

## Out of Scope

- Export charts as image/PDF
- Trend lines / historical comparison
- Custom date range picker (preset-only for now)
- Real-time updates / WebSocket
