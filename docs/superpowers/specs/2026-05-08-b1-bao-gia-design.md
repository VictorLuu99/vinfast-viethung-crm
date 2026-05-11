# B1 — Báo giá

## Summary

Sale tạo báo giá (snapshot pricing) cho lead, áp dụng policies từ A2 tại thời điểm tạo, có status workflow (draft → sent → accepted/rejected/expired) và thời hạn 7 ngày. Là tiền đề cho B2 (Đơn hàng): khi KH chấp nhận, báo giá được "khoá" và sale chuyển sang đơn hàng.

## Scope

**In:**
- `quotes` table với snapshot fields: variantId, basePrice, appliedPolicies (JSON), giftItems (JSON), tradeInValue, finalPrice, validUntil.
- Status workflow + audit timestamps.
- Quote code human-readable: `BG-<BRANCH_CODE>-<6-char-ULID-suffix>`.
- Auto-expire job: existing cron (5min hoặc 15min — chọn 15min) check `validUntil < now AND status='sent'` → set `expired`.
- 1 lead có nhiều quotes (`leadId` not unique).
- API CRUD + status transitions.
- FE: QuotesPage + tạo dialog có preview policies.

**Out:**
- PDF export, public share link, email/zalo gửi tự động — tất cả "out" theo brainstorm.
- Versioning history nội bộ (mỗi quote là entity riêng, không cần version chuỗi).
- Workflow approval — sale tạo là active luôn.

## Schema

Migration `0009_b1_bao_gia.sql`:

```sql
CREATE TABLE quotes (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,                 -- 'BG-CS1-AB12CD'
  lead_id TEXT NOT NULL REFERENCES leads(id),
  variant_id TEXT NOT NULL REFERENCES vehicle_variants(id),
  branch_id TEXT NOT NULL REFERENCES branches(id),
  status TEXT NOT NULL DEFAULT 'draft',      -- 'draft' | 'sent' | 'accepted' | 'rejected' | 'expired'
  base_price INTEGER NOT NULL,               -- snapshot from variant.priceOverride OR model.basePrice
  total_discount INTEGER NOT NULL DEFAULT 0, -- sum of applied discounts
  trade_in_value INTEGER NOT NULL DEFAULT 0, -- amount deducted from KH for old vehicle
  final_price INTEGER NOT NULL,              -- base_price - total_discount - trade_in_value
  gift_items TEXT,                           -- JSON: [{accessoryId, qty, name, sku}] (snapshot)
  applied_policies TEXT,                     -- JSON: [{policyId, name, kind, payload}] (snapshot)
  notes TEXT,
  valid_until INTEGER NOT NULL,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  sent_at INTEGER,
  decided_at INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_quote_lead ON quotes(lead_id, created_at);
CREATE INDEX idx_quote_branch_status ON quotes(branch_id, status);
CREATE INDEX idx_quote_expire ON quotes(status, valid_until);
CREATE INDEX idx_quote_creator ON quotes(created_by);

-- final_price >= 0
CREATE TRIGGER trg_quote_final_nonneg BEFORE INSERT ON quotes
FOR EACH ROW WHEN NEW.final_price < 0
BEGIN SELECT RAISE(ABORT, 'quotes: final_price must be >= 0'); END;
```

Status transitions (enforced in service):
- `draft → sent` (by sale or admin)
- `sent → accepted`, `sent → rejected` (by sale or admin)
- `sent → expired` (auto by cron)
- `draft → rejected` allowed (sale tự huỷ trước khi gửi)
- `accepted/rejected/expired` are terminal — không cho transition tiếp.

## API

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/quotes` | any | List. Query `?leadId=&status=&branchId=&saleId=`. RBAC scope: super_admin/marketing all; admin own branch; sale only own (`createdBy=me`). |
| `GET` | `/api/v1/quotes/:id` | any (with access check) | Detail. |
| `POST` | `/api/v1/quotes` | sale, admin, super_admin | Body `{ leadId, variantId, policyIds: string[], tradeInValue?, manualGiftItems?, notes?, validUntilDays? (default 7) }`. Service: lookup lead → branch_id from lead → variant → fetch each policy → validate kind/applicable → compute snapshot → create quote with status='draft'. |
| `PATCH` | `/api/v1/quotes/:id` | creator + admin/super_admin | Update notes, recompute if policies/tradeIn change (only when status='draft'). |
| `POST` | `/api/v1/quotes/:id/send` | creator + admin/super_admin | draft → sent. Set sent_at. |
| `POST` | `/api/v1/quotes/:id/accept` | creator + admin/super_admin | sent → accepted. Set decided_at. (B2 will hook here later.) |
| `POST` | `/api/v1/quotes/:id/reject` | creator + admin/super_admin | sent → rejected. Set decided_at. |
| `DELETE` | `/api/v1/quotes/:id` | creator + admin/super_admin | Hard-delete only when status='draft'. |

## Cron — auto-expire

Add to existing cron module (`apps/api/src/scheduled.ts` or wherever crons live). Runs every 15min:

```ts
async function expireQuotes(env) {
  const db = createDb(env.DB);
  const now = Date.now();
  await db.update(quotes)
    .set({ status: 'expired', updatedAt: now })
    .where(and(eq(quotes.status, 'sent'), lt(quotes.validUntil, now)));
}
```

Wire into existing cron handler. Uses index `idx_quote_expire`.

## Frontend

`QuotesPage` (route `/quotes`):
- Filter row: status, branch (super_admin), sale (admin+), date range.
- Table columns: code, lead (KH name + phone), xe (model + color), final price, status badge, validUntil, sale, createdAt, actions.
- Action buttons per row depending on status:
  - `draft`: Sửa, Gửi, Xoá
  - `sent`: Chấp nhận, Từ chối
  - terminal: chỉ xem chi tiết

Create dialog flow:
1. Chọn lead (autocomplete by lead.id or KH phone — only leads in own branch for sale/admin).
2. Chọn variant (filtered by lead's chosen vehicle interest + active).
3. Show panel: applicable policies (call `/price-policies/applicable?variantId=X&branchId=Y`).
4. Sale tick policies muốn áp dụng (UX checkbox với hiển thị giảm giá per policy).
5. Inputs: tradeInValue (0 default), notes, validUntilDays (default 7).
6. Live preview: base_price → totalDiscount (sum of ticked discount policies) → tradeIn → finalPrice.
7. Gift items preview (auto-list from gift_bundle policies ticked).
8. Submit → POST /quotes (status=draft).

After save: redirect to detail or stay in list. Detail view shows full snapshot.

Sidebar: thêm "Báo giá" group `main` (vì sale dùng hằng ngày), icon `FileText`, role `super_admin, admin, marketing, sale` (marketing read-only).

## Internal hook for B2 (Đơn hàng giai đoạn sau)

Khi B2 implement, sẽ:
- `POST /quotes/:id/accept` không tạo đơn hàng tự động ở B1. B2 sẽ ADD logic: check quote.status='accepted' khi tạo đơn hàng để pull snapshot.
- B2 sẽ gọi `applyGiftBundleDeduction()` (đã có ở A2) cho mỗi policy `gift_bundle` trong `appliedPolicies`.

## Testing

- Create quote: lookup snapshot đúng từ variant + policies.
- Compute finalPrice = base - discount - tradeIn.
- Validate variant active + policies applicable.
- Status transitions: hợp lệ (draft→sent→accepted), invalid (sent→draft) reject.
- RBAC: sale chỉ thấy own; admin scope branch; super_admin all.
- Auto-expire: cron unit test.

## Risks

- Snapshot JSON khó query — chấp nhận, FE đọc full record.
- Policies stack cộng dồn có thể cho finalPrice quá thấp; service không chặn nhưng FE warn nếu finalPrice < 50% basePrice.
- Lead không thuộc CN của sale → reject 403 ở create.
