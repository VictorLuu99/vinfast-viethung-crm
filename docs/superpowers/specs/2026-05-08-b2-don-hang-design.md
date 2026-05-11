# B2 — Đơn hàng

## Summary

Đơn hàng (orders) là entity primary thay thế dần `lead_purchases`. Workflow: `draft → deposited → delivered → completed` (+ `cancelled` từ bất kỳ trạng thái non-terminal). Khi báo giá B1 chuyển `accepted`, sale có thể "convert" thành order draft (snapshot pricing từ quote). Khi `delivered`: trừ tồn kho variant + gift accessories từ A2 policies. Cron 15-min auto-cancel order `draft` quá 7 ngày chưa nhận cọc. `lead_purchases` giữ nguyên (legacy data) — không xoá, không migrate.

## Scope

**In:**
- `orders` table mới với snapshot pricing (basePrice, totalDiscount, tradeInValue, finalPrice, depositAmount, remainingAmount, giftItems, appliedPolicies — copy từ quote nếu có).
- Workflow status + audit timestamps (depositedAt, deliveredAt, completedAt, cancelledAt).
- Order code: `DH-<BRANCH_CODE>-<6-char-ULID-suffix>`.
- Convert quote → order: endpoint `POST /quotes/:id/convert-to-order` (chỉ khi quote.status='accepted'). Hoặc tạo order trực tiếp không qua quote.
- Khi transition `delivered`: yêu cầu VIN (text), gọi `applySaleDeductionService` cho variant + `applyGiftBundleDeduction` cho mỗi gift_bundle policy đã apply. Cập nhật `lead.status='purchased'` và `customer.hasPurchased=true`.
- Khi transition `completed`: chỉ đánh dấu (không side-effect inventory).
- Cancel: revert nothing (chưa trừ kho ở draft/deposited). Nếu cancel sau khi delivered → BadRequest (terminal-ish).
- Auto-cancel cron: orders status='draft' AND createdAt < now-7d.
- API CRUD + transitions.
- FE: OrdersPage giống QuotesPage.

**Out:**
- PDF hoá đơn, in. Out.
- Refund logic — out.
- Migrate `lead_purchases` cũ sang orders — out (giữ song song).
- Multi-line items — 1 order = 1 variant duy nhất (như quote).

## Schema

Migration `0010_b2_don_hang.sql`:

```sql
CREATE TABLE orders (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                 -- 'DH-CS1-AB12CD'
  quote_id TEXT REFERENCES quotes(id),       -- nullable; null = order tạo trực tiếp
  lead_id TEXT NOT NULL REFERENCES leads(id),
  customer_id TEXT NOT NULL REFERENCES customers(id),
  variant_id TEXT NOT NULL REFERENCES vehicle_variants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  assigned_sale_id TEXT NOT NULL REFERENCES users(id),

  status TEXT NOT NULL DEFAULT 'draft',      -- 'draft' | 'deposited' | 'delivered' | 'completed' | 'cancelled'

  -- pricing snapshot
  base_price INTEGER NOT NULL,
  total_discount INTEGER NOT NULL DEFAULT 0,
  trade_in_value INTEGER NOT NULL DEFAULT 0,
  final_price INTEGER NOT NULL,              -- = base - discount - tradeIn
  deposit_amount INTEGER NOT NULL DEFAULT 0,
  remaining_amount INTEGER NOT NULL DEFAULT 0, -- = final_price - deposit_amount
  payment_method TEXT,                       -- 'cash' | 'transfer' | 'installment' (free text snapshot)

  gift_items TEXT,                           -- JSON snapshot
  applied_policies TEXT,                     -- JSON snapshot
  vin TEXT,                                  -- nhập tay khi delivered
  notes TEXT,

  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  deposited_at INTEGER,
  delivered_at INTEGER,
  completed_at INTEGER,
  cancelled_at INTEGER,
  cancel_reason TEXT,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_order_lead ON orders(lead_id, created_at);
CREATE INDEX idx_order_branch_status ON orders(branch_id, status);
CREATE INDEX idx_order_sale_status ON orders(assigned_sale_id, status);
CREATE INDEX idx_order_status_created ON orders(status, created_at);  -- for cron
CREATE UNIQUE INDEX uniq_order_quote ON orders(quote_id) WHERE quote_id IS NOT NULL;

-- non-negative checks
CREATE TRIGGER trg_order_final_nonneg BEFORE INSERT ON orders
FOR EACH ROW WHEN NEW.final_price < 0 OR NEW.deposit_amount < 0 OR NEW.remaining_amount < 0
BEGIN SELECT RAISE(ABORT, 'orders: amounts must be >= 0'); END;
CREATE TRIGGER trg_order_final_nonneg_upd BEFORE UPDATE ON orders
FOR EACH ROW WHEN NEW.final_price < 0 OR NEW.deposit_amount < 0 OR NEW.remaining_amount < 0
BEGIN SELECT RAISE(ABORT, 'orders: amounts must be >= 0'); END;
```

Status transitions (enforced in service):
- `draft → deposited`: cần `depositAmount > 0`. Set `depositedAt`.
- `deposited → delivered`: cần `vin`. Trừ kho. Set `deliveredAt`. Cập nhật lead+customer.
- `delivered → completed`: chỉ stamp. Set `completedAt`.
- `draft → cancelled` / `deposited → cancelled`: free. Set `cancelledAt`, `cancelReason`.
- `delivered → cancelled` / `completed → cancelled`: REJECT (BadRequest).
- Terminal: `completed`, `cancelled`.

## API

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/orders` | any | List. Query `?leadId=&status=&branchId=&saleId=&dateFrom=&dateTo=`. Sale: own-only. Admin: own branch. Super_admin/marketing: all. |
| `GET` | `/api/v1/orders/:id` | any | Detail. |
| `POST` | `/api/v1/orders` | sale, admin, super_admin | Body `{ leadId, variantId, policyIds?: string[], tradeInValue?, depositAmount?, paymentMethod?, notes?, quoteId? }`. Nếu `quoteId` truyền thì copy snapshot từ quote (quote phải `status='accepted'`, lead+variant phải khớp). Ngược lại tự load policies/snapshot như quote create. Status='draft'. |
| `PATCH` | `/api/v1/orders/:id` | creator + admin/super_admin | Update notes, depositAmount (re-derive remaining), paymentMethod — chỉ `draft`/`deposited`. |
| `POST` | `/api/v1/orders/:id/deposit` | creator + admin/super_admin | Body `{ depositAmount, paymentMethod? }`. draft → deposited. Validate `depositAmount > 0` & `≤ finalPrice`. |
| `POST` | `/api/v1/orders/:id/deliver` | creator + admin/super_admin | Body `{ vin: string }`. deposited → delivered. **Trừ kho variant + gifts**. Cập nhật `lead.status='purchased'`, `customer.hasPurchased=true`. |
| `POST` | `/api/v1/orders/:id/complete` | creator + admin/super_admin | delivered → completed. |
| `POST` | `/api/v1/orders/:id/cancel` | creator + admin/super_admin | Body `{ reason?: string }`. draft|deposited → cancelled. |
| `POST` | `/api/v1/quotes/:id/convert-to-order` | creator + admin/super_admin | Shortcut: tạo order draft từ quote `status='accepted'`. Returns `{ order }`. |

Quote `convert-to-order` flow: tải quote → assert `status='accepted'` → tải lead + variant → snapshot copy (basePrice, totalDiscount, tradeInValue, finalPrice, giftItems, appliedPolicies, branchId) → tạo order với `quoteId`, `assignedSaleId = lead.assignedSaleId`, `customerId = lead.customerId`, `status='draft'`, `depositAmount=0`, `remainingAmount=finalPrice`.

## Inventory side-effect khi `deliver`

```ts
// service.ts (rút gọn)
async function deliverOrderService(deps, id, vin) {
  const order = await deps.repo.getById(id);
  // ... assert RBAC, status='deposited', vin truthy

  // 1. Trừ tồn kho variant
  await applySaleDeductionService(
    { repo: deps.inventoryRepo, actor: deps.actor },
    { itemType: 'vehicle_variant', itemId: order.variantId, branchId: order.branchId, qty: 1, refLeadId: order.leadId },
  );

  // 2. Trừ gifts từ appliedPolicies snapshot
  const applied = JSON.parse(order.appliedPolicies ?? '[]') as Array<{kind: string; payload: any}>;
  for (const p of applied) {
    if (p.kind === 'gift_bundle') {
      await applyGiftBundleDeduction({
        inventoryRepo: deps.inventoryRepo,
        actor: deps.actor,
        policyPayload: p.payload,
        branchId: order.branchId,
        refLeadId: order.leadId,
      });
    }
  }

  // 3. Update order, lead, customer
  await deps.repo.update(id, { status: 'delivered', vin, deliveredAt: now, updatedAt: now });
  await deps.leadsRepo.updateStatus(order.leadId, 'purchased', deps.actor.id);
  await deps.customersRepo.update(order.customerId, { hasPurchased: true, updatedAt: now });
}
```

Lưu ý: nếu trừ kho fail (out_of_stock) → throw, transition rollback (chưa update order). Sale phải xử lý: hoặc transfer kho rồi retry, hoặc cancel order.

## Cron — auto-cancel stale draft orders

In `apps/api/src/scheduled.ts`, thêm vào nhánh `*/15 * * * *` cùng với expire quotes:

```ts
const cancelled = await autoCancelStaleDraftsService({ repo: ordersRepo }, Date.now() - 7 * 86_400_000);
console.log(JSON.stringify({ ..., ordersCancelled: cancelled }));
```

Service: update orders set status='cancelled', cancelledAt=now, cancelReason='auto_stale_draft' WHERE status='draft' AND createdAt < cutoff. Index `idx_order_status_created` cover.

## Frontend

`OrdersPage` (route `/orders`):
- Filter bar: status, branch (super_admin), sale (admin+), date range.
- Table columns: code, KH (name + phone), xe (model+color), finalPrice, depositAmount, status badge, sale, createdAt, actions.
- Action buttons per status:
  - `draft`: Sửa, Nhận cọc, Huỷ, Xoá (soft only via cancel).
  - `deposited`: Giao xe (mở dialog VIN), Huỷ.
  - `delivered`: Hoàn tất.
  - terminal (`completed`, `cancelled`): chỉ xem.

Create dialog flow:
1. (Optional) Chọn quote đã accepted → tự fill snapshot. Hoặc tạo trực tiếp:
2. Chọn lead → variant → policies (giống QuotesPage).
3. Inputs: tradeInValue, depositAmount, paymentMethod (select cash/transfer/installment), notes.
4. Live preview: finalPrice, remaining = final - deposit.
5. Submit → POST /orders (status=draft).

Deposit dialog: input depositAmount, paymentMethod → POST /orders/:id/deposit.
Deliver dialog: input VIN (required) → POST /orders/:id/deliver.
Cancel dialog: optional reason → POST /orders/:id/cancel.

QuotesPage: thêm action "Tạo đơn hàng" cho quote `accepted` → POST /quotes/:id/convert-to-order → redirect /orders.

Sidebar: thêm "Đơn hàng" group `main`, icon `ShoppingCart`, all roles (marketing read-only).

## Testing

- crud.test.ts: create order direct, create from quote (snapshot copy), RBAC sale own/admin branch/super_admin all, update only draft/deposited.
- transitions.test.ts: draft→deposited (require depositAmount>0), deposited→delivered (require VIN, deduct stock), delivered→completed, cancel from draft/deposited OK, delivered→cancelled REJECT.
- deliver-stock.test.ts: deliver trừ đúng kho variant + gifts; out_of_stock fail → status not changed.
- cron.test.ts: auto-cancel chỉ tác động draft >7d.

## Risks

- Out-of-stock at deliver: sale phải biết check kho trước. FE warn nếu kho = 0 ở dialog deliver.
- VIN duplicate: KHÔNG enforce unique ở v1 (free-text, sale có thể nhập sai). Để admin verify thủ công.
- Race condition: 2 sale cùng deliver 1 variant cuối cùng → 1 fail bằng `tryDecrement` (đã có CHECK constraint).
- Quote convert race: `uniq_order_quote` đảm bảo 1 quote chỉ tạo 1 order.

## Internal hooks for downstream

- C1 (Tasks): khi delivered có thể auto-tạo task "Bàn giao xe" — nhưng KHÔNG implement ở B2 (để C1 hook ngược lại).
- D1 (KPI): KPI tính từ `orders WHERE status='delivered'` (không tính cancelled). KPI module read trực tiếp orders table.
- D2 (Reports): doanh thu = SUM(finalPrice) WHERE status='delivered' theo period+sale+branch.
