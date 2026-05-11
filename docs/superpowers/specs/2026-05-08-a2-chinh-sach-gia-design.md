# A2 — Chính sách giá

## Summary

Quản lý chính sách giá: giảm giá (%/VND), quà tặng kèm phụ kiện, trade-in xe cũ. Áp dụng theo mẫu xe / biến thể, có thời gian hiệu lực, có scope chi nhánh. Stack tất cả policy đủ điều kiện. Nền tảng cho B1 (Báo giá) và B2 (Đơn hàng) sau.

## Scope

**In:**
- 3 kind: `discount`, `gift_bundle`, `trade_in` — một bảng `price_policies` + JSON payload + bảng targets riêng.
- Auto-trừ tồn kho phụ kiện khi B2 chốt đơn có gift_bundle (hook giống `applySaleDeduction`).
- Stack-all logic: API trả về list mọi policy đủ điều kiện cho `(variant, branch, at)`. Caller (B1/B2) cộng dồn.
- RBAC: super_admin tạo policy global hoặc bất kỳ CN; admin chỉ tạo policy `branchId = mình`.
- FE: trang `PricePoliciesAdminPage` với form theo kind.

**Out:**
- Policy theo phương thức thanh toán, theo lead source, theo customer segment — để giai đoạn sau.
- Workflow duyệt — admin tạo là active luôn (giống các module khác).

## Schema

Migration `0008_a2_chinh_sach_gia.sql`:

```sql
CREATE TABLE price_policies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT,
  kind TEXT NOT NULL,                   -- 'discount' | 'gift_bundle' | 'trade_in'
  payload TEXT NOT NULL,                -- JSON, validated by Zod per kind
  start_at INTEGER NOT NULL,
  end_at INTEGER NOT NULL,
  branch_id TEXT REFERENCES branches(id),  -- null = global
  active INTEGER NOT NULL DEFAULT 1,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_pp_active_dates ON price_policies(active, start_at, end_at);
CREATE INDEX idx_pp_branch ON price_policies(branch_id);

CREATE TABLE price_policy_targets (
  policy_id TEXT NOT NULL REFERENCES price_policies(id) ON DELETE CASCADE,
  item_type TEXT NOT NULL,              -- 'vehicle_model' | 'vehicle_variant'
  item_id TEXT NOT NULL,
  PRIMARY KEY (policy_id, item_type, item_id)
);
CREATE INDEX idx_ppt_item ON price_policy_targets(item_type, item_id);

-- CHECK trigger: end_at > start_at
CREATE TRIGGER trg_pp_dates BEFORE INSERT ON price_policies
FOR EACH ROW WHEN NEW.end_at <= NEW.start_at
BEGIN SELECT RAISE(ABORT, 'price_policies: end_at must be > start_at'); END;
```

Payload shapes (Zod):
- `discount`: `{ discountType: 'percent' | 'amount', discountValue: number }` (percent: 1-50, amount: integer VND)
- `gift_bundle`: `{ items: [{ accessoryId: string, qty: number }] }` (items.length ≥ 1)
- `trade_in`: `{ minDeduction: number, maxDeduction: number, notes?: string }`

## API

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/price-policies` | any | List, filter `?kind=`, `?active=`, `?branchId=`. Admin tự động bị scope `branchId IN (null, own)`. |
| `GET` | `/api/v1/price-policies/:id` | any | Detail kèm targets |
| `POST` | `/api/v1/price-policies` | super_admin, admin | Body có `targets: [{ itemType, itemId }]`. Admin: `branchId` phải null hoặc = own. |
| `PATCH` | `/api/v1/price-policies/:id` | super_admin, admin (own) | Update fields + (replace) targets nếu gửi. |
| `DELETE` | `/api/v1/price-policies/:id` | super_admin, admin (own) | Hard delete (cascade targets). Không có inventory dependency, OK. |
| `GET` | `/api/v1/price-policies/applicable` | any | Query `?variantId=&branchId=&at=` (default `at=now()`). Trả list policies đủ điều kiện: active = 1, `start_at ≤ at ≤ end_at`, `branch_id IN (null, branchId)`, target match variant OR target match parent model. Dùng cho B1/B2 sau. |

## Internal service hook

`pricePolicyService.applyGiftBundleDeduction({ db, policyId, branchId, refLeadId, userId })` — khi B2 chốt đơn có policy kind=`gift_bundle`, gọi hàm này để trừ tồn kho từng phụ kiện trong payload. Mỗi accessory item gọi `inventoryService.applySaleDeduction` riêng. Nếu CN không đủ tồn → throw `OUT_OF_STOCK`.

## Frontend

`PricePoliciesAdminPage` (route `/admin/price-policies`):
- Filter: kind, active, branch (super_admin), search
- Table: tên, kind, thời gian, scope (branch), targets (count), active
- Dialog tạo/sửa: 
  - Common fields: name, description, startAt, endAt (datetime), branchId (super_admin chọn, admin auto), active
  - Kind selector + subform tương ứng:
    - `discount`: discountType (percent/amount) + discountValue
    - `gift_bundle`: multi-add accessory + qty (chọn từ accessories list)
    - `trade_in`: minDeduction, maxDeduction, notes
  - Targets: multi-pick từ models/variants (treeview hoặc 2 search box)

Sidebar nav: thêm "Chính sách giá" vào group `admin`, role super_admin + admin, icon `Tag` từ lucide.

## Testing

- API: tạo mỗi kind, validate payload theo Zod, RBAC admin scope, applicable filter trả đúng theo time/branch/target.
- Cascade delete targets.
- Trigger end_at > start_at.

## Risks

- Payload JSON khó query — nhưng FE/B1 chỉ đọc full record, không filter trên payload. OK.
- Stack-all có rủi ro discount + gift + trade-in cùng lúc gây lỗ. UI sẽ cảnh báo khi tổng giảm > 30% giá xe — chỉ cảnh báo, không chặn.
