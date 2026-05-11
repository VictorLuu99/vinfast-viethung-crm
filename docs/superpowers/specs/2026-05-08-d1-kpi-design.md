# D1 — Mục tiêu / KPI

## Summary

Bảng `kpi_targets` lưu mục tiêu theo `period` (YYYY-MM), `scope` ('sale'|'branch'), `scopeId` (userId hoặc branchId), `metric` ('orders_count'|'revenue'), `targetValue`. Admin/super_admin tạo + sửa target. Tất cả role xem progress (sale: own; admin: branch). KPI thực hiện = aggregate orders WHERE status='delivered' AND deliveredAt trong period. Endpoint `/kpi/progress` trả về list target + actual + percent. Mở rộng LeaderboardPage hiện có để gắn KPI hoàn thành %. Thêm trang KPIPage.

## Scope

**In:**
- `kpi_targets` table.
- API CRUD targets + progress endpoint.
- KPIPage (admin tạo/sửa, sale xem own).
- Cập nhật LeaderboardPage: thêm cột "% KPI" cho sale (orders_count vs target).

**Out:**
- KPI lịch sử so sánh tháng trước.
- Auto-set targets từ tháng trước.
- Multi-metric weighting.

## Schema

Migration `0013_d1_kpi.sql`:

```sql
CREATE TABLE kpi_targets (
  id TEXT PRIMARY KEY,
  period TEXT NOT NULL,                     -- 'YYYY-MM'
  scope TEXT NOT NULL,                      -- 'sale' | 'branch'
  scope_id TEXT NOT NULL,                   -- user_id or branch_id
  metric TEXT NOT NULL,                     -- 'orders_count' | 'revenue'
  target_value INTEGER NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX uniq_kpi ON kpi_targets(period, scope, scope_id, metric);
CREATE INDEX idx_kpi_period ON kpi_targets(period);

-- non-negative target
CREATE TRIGGER trg_kpi_target_nonneg BEFORE INSERT ON kpi_targets
FOR EACH ROW WHEN NEW.target_value < 0
BEGIN SELECT RAISE(ABORT, 'kpi_targets: target_value must be >= 0'); END;
CREATE TRIGGER trg_kpi_target_nonneg_upd BEFORE UPDATE ON kpi_targets
FOR EACH ROW WHEN NEW.target_value < 0
BEGIN SELECT RAISE(ABORT, 'kpi_targets: target_value must be >= 0'); END;
```

## API

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/kpi/targets?period=&scope=&scopeId=` | any | List targets. Admin/super_admin: all in scope; sale: own (scopeId=actor.id); branch admin: chính branch. |
| `POST` | `/api/v1/kpi/targets` | admin, super_admin | Body `{ period, scope, scopeId, metric, targetValue }`. Upsert by uniq index. |
| `PATCH` | `/api/v1/kpi/targets/:id` | admin, super_admin | Update targetValue. |
| `DELETE` | `/api/v1/kpi/targets/:id` | admin, super_admin | Hard-delete. |
| `GET` | `/api/v1/kpi/progress?period=&scope=&scopeId=` | any | Returns array `[{ target, actual, percent, scope, scopeId, scopeName, metric }]`. Computes from orders.status='delivered' AND deliveredAt trong period. Sale: own only. Admin: branch only (scope='branch' branchId match OR scope='sale' for sale users in branch). |

`getKpiProgress` algo:
1. Resolve period → monthStart/monthEnd ms.
2. Load targets matching scope/scopeId filter.
3. For each target:
   - if scope='sale': SUM(finalPrice) and COUNT(*) from orders WHERE assignedSaleId=scopeId AND status='delivered' AND deliveredAt BETWEEN [start, end).
   - if scope='branch': filter branchId=scopeId.
4. Pick actual based on metric: count → orders count; revenue → sum.
5. Compute percent = Math.round((actual / target) * 100), clamp [0, 999].
6. Join in scope name (user.fullName or branch.name) for display.

Default period if not given = current month.

## Frontend

`KPIPage` (route `/kpi`):
- Period selector (default current month).
- Tab `Mục tiêu`: list targets (admin có thêm "Thêm mục tiêu" / "Sửa" / "Xoá" actions).
- Tab `Tiến độ`: list progress with progress bar. Mỗi card: tên (sale/branch), metric, actual / target, percent.
- Sale view: chỉ tab Tiến độ, scope='sale' với scopeId=me.
- Admin: thấy targets+progress trong own branch.
- Super_admin: tất cả.

Create target dialog:
- period (month picker — sử dụng input type='month').
- scope select (sale/branch).
- scopeId: nếu scope='sale' → dropdown sale users (filter by branch của admin); nếu scope='branch' → dropdown branches.
- metric select (orders_count / revenue).
- targetValue input (number).

LeaderboardPage extension:
- Hook `useLeaderboard` hiện trả `{ sales: [{saleId, displayName, ...}] }`. Gọi thêm `/kpi/progress?period=current&scope=sale` → match theo saleId, render cột "% KPI" với progress bar nhỏ.
- Period filter (mặc định current month).

Sidebar: thêm "KPI" group `reports`, icon `Target`. Roles: super_admin, admin, sale.

## Testing

- crud.test.ts: admin create/update/delete; sale forbidden write.
- progress.test.ts (4 tests): sale progress = own delivered orders count + revenue; branch progress = sum across sale users; period filter works; percent calc correct.

## Risks

- Period format strict 'YYYY-MM'. Validate ở Zod regex.
- Currency = VND (integer, không decimal). OK với existing schema.
- Cancel order không tính, đúng (filter status='delivered').
