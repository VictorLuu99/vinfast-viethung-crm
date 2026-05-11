# C3 — Bàn làm việc (Workspace HomePage)

## Summary

Thay thế HomePage hiện tại bằng workspace nhiều widget tuỳ role. Các DashboardX components cũ giữ nguyên (route `/dashboard` chuyển sang chứa chúng) — workspace là entry mặc định mới (`/`). Workspace tổng hợp dữ liệu từ các module đã có (tasks, leads, quotes, orders, inventory) qua endpoint có sẵn + 1 endpoint summary mới gộp KPI tháng đơn giản.

## Scope

**In:**
- New endpoint `GET /api/v1/reports/workspace-summary` trả về tổng quan tháng hiện tại + counts widgets — single round-trip cho FE.
- New `WorkspacePage` (= HomePage mới) với layout grid widget per role.
- Move existing dashboards behind `/dashboard` route (admin/sale/ceo/marketing) — link từ workspace "Xem báo cáo chi tiết".
- Sidebar entry "Bàn làm việc" → `/`.

**Out:**
- Customizable widgets/dashboards per user.
- Real-time websocket — query polls every 60s nếu cần, default đứng yên.

## API: workspace-summary

`GET /api/v1/reports/workspace-summary` — params optional `?branchId=&saleId=`. Auto-scope per role.

Response shape:
```ts
{
  // Always:
  todayTasks: { total: number; done: number; overdue: number; pending: number };
  activeLeads: { total: number; uncontacted: number; warm: number; hot: number };
  pendingQuotes: number;       // status='sent' AND validUntil>now
  processingOrders: { draft: number; deposited: number };
  monthlyKpi: { ordersDelivered: number; revenue: number };  // status='delivered' AND deliveredAt in current month

  // Admin/super_admin only:
  lowStock?: Array<{ itemType: string; itemId: string; name: string; quantity: number; branchId: string }>;
}
```

Implementation in `apps/api/src/modules/reports/`:
- New service `getWorkspaceSummaryService(deps, opts)`.
- Sale scope: tasks/leads/quotes/orders filter by assignedSaleId/createdBy=actor.id; ignore lowStock.
- Admin scope: filter by branchId=actor.branchId.
- Super_admin/marketing: all.
- Low stock threshold: 3 (constant). Limit top 10 rows.

## FE — WorkspacePage

`apps/web/src/pages/WorkspacePage.tsx`:
- Greeting header: "Chào, {user.fullName} — Hôm nay {today}".
- Grid 12-col layout (Tailwind):
  - **Tasks today card**: stats (total/done/overdue/pending) + "Xem tất cả" → /tasks.
  - **Active leads card**: stats (uncontacted/warm/hot) + link → /leads.
  - **Quotes pending card**: số sent quotes + link → /quotes?status=sent.
  - **Orders processing card**: 2 stat (draft/deposited) + link → /orders.
  - **KPI tháng card**: số đơn delivered + revenue VND + link → /kpi (D1) hoặc /stats fallback.
  - **Low stock card** (admin/super_admin only): list top 5 (item, qty, branch) + link → /inventory.
  - **Quick actions row**: 4 button → /leads new, /quotes new, /orders new, /tasks new.

Use shadcn `Card` components. Loading skeleton trên mỗi card.

`apps/web/src/pages/HomePage.tsx`: thay nội dung từ switch DashboardX → render `<WorkspacePage />`.

Move `DashboardX` thành route `/dashboard`:
- New `DashboardPage.tsx` (1 file mới hoặc tận dụng switch logic hiện tại của HomePage cũ): switch role → render DashboardX.
- Add route `/dashboard` in router.tsx.
- Sidebar: thêm "Báo cáo cũ" → /dashboard (hoặc gắn link từ Workspace cards). Để giữ navigation, thêm entry "Báo cáo" group `reports`. Marketing không có DashboardMarketing? — đã có, OK.

## Testing

- workspace-summary.test.ts (3 tests): sale scope returns own counts; admin returns branch; super_admin all + lowStock present.

## Risks

- Endpoint single-shot phải fast — nhiều COUNT queries serial → có thể 200-500ms. Acceptable.
- KPI tháng = SUM(finalPrice) WHERE status='delivered' AND deliveredAt BETWEEN month_start AND month_end. Index `idx_order_status_created` không cover deliveredAt — nhưng dữ liệu < 100 rows/tháng → table-scan OK.
- Cards nhỏ — nội dung Vietnamese ngắn, không scroll.
