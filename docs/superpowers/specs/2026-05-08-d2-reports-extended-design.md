# D2 — Báo cáo mở rộng

## Summary

Trang ReportsPage tổng hợp 4 báo cáo: doanh thu (theo sale/CN/model/period), tồn kho (current + turnover), hiệu suất sale (conversion rate lead→quote→order), trade-in. Mỗi báo cáo có filter custom date range, bảng + biểu đồ (recharts đã có), và export CSV. Backend bổ sung endpoint per báo cáo aggregate. Trade-in báo cáo đọc từ orders.tradeInValue > 0.

## Scope

**In:**
- 4 endpoint mới trong reports module: revenue, inventory-turnover, sale-performance, trade-in.
- ReportsPage FE: tab navigation 4 báo cáo + filter bar (date range, branch, group-by). Each tab table + chart + CSV export button.
- CSV generated client-side (no server-side export — keep API simple).
- Sidebar entry "Báo cáo".

**Out:**
- PDF export.
- Scheduled email reports — đã có cron daily/weekly/monthly via Telegram (không thay đổi).
- Drill-down clicks.
- Custom user-defined reports.

## API

### 1. `GET /api/v1/reports/revenue?dateFrom=&dateTo=&branchId=&saleId=&groupBy=sale|branch|model|day`
Aggregate orders WHERE status='delivered' AND deliveredAt BETWEEN [from, to). Group by chosen dimension. Returns:
```ts
{ rows: Array<{ key: string; keyName: string; ordersCount: number; revenue: number }>; totalOrders: number; totalRevenue: number }
```
Sale scope: own only. Admin scope: branch only. Super_admin: all.

### 2. `GET /api/v1/reports/inventory-turnover?dateFrom=&dateTo=&branchId=&itemType=`
Returns 2 sections:
- `current`: current inventory snapshot grouped by (branchId,itemType,itemId) with name + quantity.
- `turnover`: SUM(delta WHERE reason='sale') per item over period (i.e. số lượng bán). Computed from inventory_movements WHERE reason='sale' AND createdAt BETWEEN.

Response:
```ts
{ current: Array<{ itemType, itemId, name, branchId, quantity }>;
  turnover: Array<{ itemType, itemId, name, branchId, soldQty }>; }
```

### 3. `GET /api/v1/reports/sale-performance?dateFrom=&dateTo=&branchId=&saleId=`
Per sale user (in scope), compute:
- leadsAssigned: count leads với assignedSaleId=user.id AND createdAt BETWEEN.
- quotesCreated: count quotes với createdBy=user.id AND createdAt BETWEEN.
- ordersCreated: count orders với assignedSaleId=user.id AND createdAt BETWEEN.
- ordersDelivered: count orders với assignedSaleId=user.id AND status='delivered' AND deliveredAt BETWEEN.
- conversionLeadToQuote: quotesCreated / leadsAssigned (percent rounded).
- conversionQuoteToOrder: ordersCreated / quotesCreated.
- revenue: SUM(finalPrice) on delivered orders BETWEEN.

Response:
```ts
{ rows: Array<{ saleId, displayName, branchId, leadsAssigned, quotesCreated, ordersCreated, ordersDelivered, conversionL2Q, conversionQ2O, revenue }> }
```

### 4. `GET /api/v1/reports/trade-in?dateFrom=&dateTo=&branchId=`
Orders WHERE status='delivered' AND tradeInValue > 0 AND deliveredAt BETWEEN. Returns:
```ts
{ rows: Array<{ orderId, code, customerName, customerPhone, variantSku, modelName, tradeInValue, finalPrice, branchName, saleName, deliveredAt }>;
  totalCount: number; totalTradeIn: number }
```

## Frontend

`ReportsPage` (route `/reports`):
- Top filter bar: dateFrom + dateTo (default last 30 days), branch select (super_admin), preset buttons (7d/30d/QTD/YTD).
- Tab strip: Doanh thu | Tồn kho | Hiệu suất sale | Trade-in.

**Tab Doanh thu:**
- Sub-filter: groupBy select (sale/branch/model/day). saleId filter (admin+).
- Bar chart (recharts): x=keyName, y=revenue. Đồng thời stack count.
- Table: keyName, ordersCount, revenue (formatted VND).
- "Xuất CSV" button → generate CSV client-side (use simple builder, escape commas).

**Tab Tồn kho:**
- 2 sub-tabs: "Hiện tại" và "Bán ra".
- Current: table itemName, branchName, quantity. Filter itemType.
- Turnover: table itemName, branchName, soldQty over period. Bar chart top 10.
- CSV button per sub-tab.

**Tab Hiệu suất sale:**
- Table: tên, branch, leads, quotes, orders, delivered, % L→Q, % Q→O, revenue.
- Sortable columns (click header).
- CSV button.

**Tab Trade-in:**
- Table: orderCode, customer, model, tradeInValue, finalPrice, sale, branch, deliveredAt.
- Summary line: tổng orders + tổng trade-in.
- CSV button.

Sidebar: thêm "Báo cáo chi tiết" group `reports`, icon `FileBarChart`. Roles: super_admin, admin, sale (sale chỉ thấy own data — backend scope; FE không hide tab).

## CSV utility

Add `apps/web/src/lib/csv.ts`:
```ts
export function downloadCSV(filename: string, headers: string[], rows: (string|number)[][]) {
  const escape = (v: string|number) => {
    const s = String(v);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
    return s;
  };
  const csv = [headers.map(escape).join(','), ...rows.map(r => r.map(escape).join(','))].join('\n');
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' });  // BOM for Excel
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename; a.click();
  URL.revokeObjectURL(url);
}
```

## Testing

- revenue.test.ts (3 tests): groupBy=sale matches counts; date range filter; sale scope only own.
- inventory-turnover.test.ts (2 tests): current snapshot returned; turnover sums sale movements only.
- sale-performance.test.ts (2 tests): conversion rates correct; sale scope.
- trade-in.test.ts (2 tests): only includes orders with tradeInValue>0 + status='delivered'; date range filter.

## Risks

- N+1: per-sale aggregates → use single GROUP BY query and join user info.
- Dates timezone — backend uses ms epoch. Frontend converts via `new Date(ms).toLocaleString('vi-VN')`. Group-by-day uses Math.floor(ms/86400000) — UTC bucket; Vietnam UTC+7 offset shift bias → acceptable v1.
- Sale scope on inventory turnover: sale role typically không xem tồn kho. Backend forbid sale role on this endpoint (return 403).
