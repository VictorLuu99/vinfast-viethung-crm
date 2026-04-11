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

### Existing endpoints (no changes needed)

- `GET /reports/dashboard?branchId&dateFrom&dateTo` — provides `totals` for KPI cards
- `GET /reports/sales-performance?branchId&dateFrom&dateTo` — per-sale breakdown with `total`, `purchased`, `closeRate`, `noteRate`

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

### Modification to existing endpoint

**`GET /reports/sales-performance`** — add `staleRate` field to each sale's response object. Calculated as: (number of leads with no status update in 24h) / total leads * 100.

## Charts

### Library

`recharts` — add to `apps/web/package.json` as production dependency.

### Components

All in `apps/web/src/components/stats/`:

| Component | Chart Type | Data Source | Color | Display |
|-----------|-----------|-------------|-------|---------|
| `LeadsBySaleChart.tsx` | Recharts `PieChart` (donut) | sales-performance `total` | Blue (#3b82f6 palette) | Donut with legend: name + % + count |
| `CloseRateChart.tsx` | Recharts `BarChart` (horizontal) | sales-performance `closeRate` | Green (#10b981 palette) | Sorted high→low, label % |
| `CareQualityChart.tsx` | Recharts `BarChart` (horizontal) | sales-performance avg(noteRate, 100-staleRate) | Amber (#f59e0b palette) | Sorted high→low, label % |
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

Selecting a preset re-fetches all 3 API calls with updated `dateFrom`/`dateTo`. State is local to component.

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

Existing hooks to reuse:
- `useDashboard(branchId?, dateFrom?, dateTo?)` — for KPI totals
- `useSalesPerformance(branchId?)` — needs dateFrom/dateTo params added

## Out of Scope

- Export charts as image/PDF
- Trend lines / historical comparison
- Custom date range picker (preset-only for now)
- Real-time updates / WebSocket
