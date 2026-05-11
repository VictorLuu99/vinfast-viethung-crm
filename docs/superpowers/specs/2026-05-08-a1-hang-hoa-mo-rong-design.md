# A1 — Hàng hóa mở rộng (Catalog & Inventory)

## Summary

Mở rộng quản lý hàng hóa và thêm mô-đun tồn kho cho CRM xe máy điện. Thêm biến thể màu cho mẫu xe, sản phẩm phụ kiện độc lập, tồn kho theo chi nhánh, điều chỉnh thủ công, phiếu chuyển kho 1 bước giữa CN, và audit log mọi biến động. Đây là sub-project nền tảng (giai đoạn A) của định hướng CRM kiểu Misa — tiền đề cho Báo giá / Đơn hàng / Báo cáo tồn kho ở các giai đoạn sau.

## Context & Scope

### Bối cảnh
- CRM Việt Hùng phục vụ 6 chi nhánh, 30–50 user, bán xe máy điện B2C.
- Đã có: `vehicle_models` (read-only mở rộng CRUD ở phase trước), `lead_purchases` (lưu `vehicleModelId + color` text tự do), không có khái niệm tồn kho.
- Đại lý cần biết tồn theo CN để: tư vấn đúng màu sẵn có, lập kế hoạch nhập, theo dõi luân chuyển nội bộ.

### Trong phạm vi (in-scope)
- Biến thể xe **chỉ theo màu** (`vehicle_variants`).
- Phụ kiện là sản phẩm độc lập có tồn kho riêng (`accessories`).
- Tồn kho theo `(item, branch) → quantity`, polymorphic giữa xe và phụ kiện.
- Điều chỉnh thủ công với lý do (nhập về, xuất, điều chỉnh).
- Phiếu chuyển CN 1 bước (không cần duyệt 2 bước).
- Audit log mọi thay đổi tồn (`inventory_movements`).
- API hook `applySaleDeduction()` để sub-project B2 (Đơn hàng) gọi sau.
- RBAC: super_admin full mọi CN; admin chỉ thao tác tồn CN của mình; marketing/sale read-only.

### Ngoài phạm vi (out-of-scope, để giai đoạn sau)
- Số khung / số máy (VIN-level tracking) — đã quyết chỉ track số lượng theo biến thể.
- Phụ kiện có biến thể (size/màu) — chỉ 1 SKU = 1 sản phẩm.
- Phiếu nhập / xuất kho dạng workflow chính thức (chỉ cần điều chỉnh + ghi lý do).
- Phiếu chuyển 2 bước (request → confirm) — chọn 1 bước cho gọn.
- Hóa đơn điện tử VAT, trả hàng, hủy đơn — đã loại khỏi scope CRM tổng thể.
- Giá vốn (COGS) — chỉ track số lượng, không track cost.
- Tự động trừ tồn khi bán — sẽ implement ở B2 (Đơn hàng); A1 chỉ expose service.

## Current State

- `vehicle_models { id, name, category, basePrice, active, sortOrder }` — 10 models seeded.
- `lead_purchases { leadId, vehicleModelId, color, salePrice, ... }` — `color` là text tự do, không link biến thể.
- Module `catalog` (`apps/api/src/modules/catalog/`) có CRUD cho `vehicle_models`.
- `VehicleModelsAdminPage.tsx` cho admin/super_admin thao tác mẫu xe.
- Không có module `inventory`, không có khái niệm biến thể, không có phụ kiện trong DB.

## Design

### 1. Module structure

**Backend (`apps/api/src/modules/`):**
- `catalog/` — mở rộng:
  - `routes.ts` — thêm endpoints variants + accessories
  - `repo.ts` — thêm CRUD variant/accessory, query nested model+variants
  - `service.ts` — validate SKU unique, soft-delete chặn nếu còn tồn > 0
  - `access.ts` — giữ pattern `requireRole('super_admin', 'admin')`
  - `__tests__/` — variants + accessories integration
- `inventory/` — mới:
  - `routes.ts` — endpoints tồn, adjust, transfer, movements
  - `repo.ts` — query/upsert inventory polymorphic, append movements, transfer atomically
  - `service.ts` — `adjustStock()`, `transferStock()`, `applySaleDeduction()` (cho B2)
  - `access.ts` — admin auto-scope branchId của user
  - `types.ts` — `ItemType`, `InventoryReason` enums
  - `__tests__/` — adjust/transfer/RBAC/concurrent

**Frontend (`apps/web/src/pages/`):**
- `VehicleModelsAdminPage.tsx` — mở rộng để quản lý variants nested.
- `AccessoriesAdminPage.tsx` — mới.
- `InventoryPage.tsx` — mới (route `/inventory`).
- `InventoryTransfersPage.tsx` — mới (route `/inventory/transfers`).
- `InventoryMovementsPage.tsx` — mới (route `/inventory/movements`).
- Sidebar nav: group "Hàng hóa" gom 5 trang trên; sale/marketing chỉ thấy "Tồn kho" read-only.

**Shared (`packages/shared/`):** thêm Zod schemas và enums:
- `ItemType = 'vehicle_variant' | 'accessory'`
- `InventoryReason = 'manual_in' | 'manual_out' | 'transfer_in' | 'transfer_out' | 'sale' | 'adjustment'`
- Schema input cho `AdjustStock`, `CreateTransfer`, `CreateVariant`, `CreateAccessory`.

### 2. Database schema

Migration mới: `0006_a1_hang_hoa.sql`.

#### `vehicle_models` — mở rộng
Thêm 2 cột:
- `sku TEXT UNIQUE` — vd `"KLARA-S"`. Backfill từ `name` slugified cho data hiện có.
- `description TEXT` nullable.

#### `vehicle_variants` — mới
```sql
CREATE TABLE vehicle_variants (
  id TEXT PRIMARY KEY,
  model_id TEXT NOT NULL REFERENCES vehicle_models(id),
  color TEXT NOT NULL,
  sku TEXT NOT NULL UNIQUE,
  price_override INTEGER,           -- null = dùng vehicle_models.base_price
  sort_order INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX uniq_variant_model_color ON vehicle_variants(model_id, color);
CREATE INDEX idx_variant_model ON vehicle_variants(model_id);
```

#### `accessories` — mới
```sql
CREATE TABLE accessories (
  id TEXT PRIMARY KEY,
  sku TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT,
  base_price INTEGER NOT NULL,
  description TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
```

#### `inventory` — polymorphic
```sql
CREATE TABLE inventory (
  item_type TEXT NOT NULL,            -- 'vehicle_variant' | 'accessory'
  item_id TEXT NOT NULL,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  quantity INTEGER NOT NULL DEFAULT 0 CHECK (quantity >= 0),
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (item_type, item_id, branch_id)
);
CREATE INDEX idx_inv_branch_type ON inventory(branch_id, item_type);
```

Lưu ý: không có FK cứng từ `inventory.item_id` đến variants/accessories vì polymorphic. Validate ở service layer (kiểm tra item tồn tại + active trước khi thao tác).

#### `inventory_movements` — audit log
```sql
CREATE TABLE inventory_movements (
  id TEXT PRIMARY KEY,
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  branch_id TEXT NOT NULL REFERENCES branches(id),
  delta INTEGER NOT NULL CHECK (delta != 0),
  reason TEXT NOT NULL,               -- enum InventoryReason
  ref_type TEXT,                      -- 'transfer' | 'lead' | null
  ref_id TEXT,
  user_id TEXT NOT NULL REFERENCES users(id),
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_mv_item_created ON inventory_movements(item_type, item_id, created_at);
CREATE INDEX idx_mv_branch_created ON inventory_movements(branch_id, created_at);
```

#### `inventory_transfers` — phiếu chuyển 1 bước
```sql
CREATE TABLE inventory_transfers (
  id TEXT PRIMARY KEY,
  from_branch_id TEXT NOT NULL REFERENCES branches(id),
  to_branch_id TEXT NOT NULL REFERENCES branches(id),
  item_type TEXT NOT NULL,
  item_id TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  CHECK (from_branch_id != to_branch_id)
);
CREATE INDEX idx_xfer_from_created ON inventory_transfers(from_branch_id, created_at);
CREATE INDEX idx_xfer_to_created ON inventory_transfers(to_branch_id, created_at);
```

#### Migration cho dữ liệu legacy
Trong cùng migration `0006`:
1. Backfill `vehicle_models.sku` từ `name` (uppercase + dấu cách → `-`, bỏ dấu tiếng Việt).
2. Tạo `vehicle_variants` cho mỗi cặp `(vehicleModelId, color_normalized)` distinct xuất hiện trong `lead_purchases` với `color IS NOT NULL AND TRIM(color) != ''`. Quy tắc normalize cố định để backfill deterministic:
   - Trim whitespace, collapse spaces.
   - Lowercase rồi capitalize từ đầu (vd `"  ĐEN nhám "` → `"Đen Nhám"`) — lưu vào `color`.
   - SLUG cho SKU: lowercase, bỏ dấu tiếng Việt, thay space bằng `-`, uppercase (vd `"Đen Nhám"` → `DEN-NHAM`).
   - SKU = `<MODEL_SKU>-<COLOR_SLUG>`. Nếu va chạm (cùng model+slug từ 2 biến thể text khác nhau sau normalize) → gộp về 1 variant duy nhất.
   - Rows có `color` null/rỗng: bỏ qua (không tạo variant); migration log số lượng skip để admin tự xử lý.
3. **Không** thay đổi schema `lead_purchases`. Việc thay thế bằng entity Đơn hàng để ở B2.
4. **Không** seed inventory — admin nhập tay sau khi merge.

### 3. API endpoints

Tất cả endpoints dưới `/api/`. Response: `{ data }` thành công, `{ error, code, details }` thất bại (theo convention).

#### Catalog (mở rộng module hiện có)
| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/catalog/vehicle-models` | any | List models, có thể `?include=variants` |
| `POST/PATCH/DELETE` | `/catalog/vehicle-models[/:id]` | super_admin, admin | CRUD. DELETE: service luôn chuyển sang soft-delete (`active=false`) nếu model còn tồn > 0 ở bất kỳ CN hoặc đã có lead_purchases tham chiếu; ngược lại hard-delete cascade variants. Response cho client biết kết quả thực tế (`deleted` vs `deactivated`). |
| `GET` | `/catalog/vehicle-models/:id/variants` | any | List variants của model |
| `POST` | `/catalog/vehicle-models/:id/variants` | super_admin, admin | Tạo variant |
| `PATCH` | `/catalog/variants/:id` | super_admin, admin | Cập nhật variant |
| `DELETE` | `/catalog/variants/:id` | super_admin, admin | Cùng quy tắc với model: soft-delete nếu còn tồn > 0 hoặc đã có lead_purchases; ngược lại hard-delete. |
| `GET` | `/catalog/accessories` | any | List, filter `?active=`, `?q=` |
| `POST/PATCH/DELETE` | `/catalog/accessories[/:id]` | super_admin, admin | CRUD. DELETE: soft-delete nếu còn tồn > 0; ngược lại hard-delete. |

#### Inventory (module mới)
| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/inventory` | any | List tồn. Query: `branchId?`, `itemType?`, `q?`, `lowStockThreshold?` (integer; nếu set thì chỉ trả rows có `quantity <= threshold`). Admin auto-scope `branchId` của mình. |
| `GET` | `/inventory/:itemType/:itemId` | any | Detail tồn của 1 item across CN (admin chỉ thấy CN của mình) |
| `POST` | `/inventory/adjust` | super_admin, admin | Body `{ itemType, itemId, branchId, delta, reason, note? }`. Admin chỉ chỉnh `branchId` = mình. Tx: read inventory → validate `qty + delta >= 0` → update + insert movement. `reason` ∈ `manual_in / manual_out / adjustment`. |
| `POST` | `/inventory/transfers` | super_admin, admin | Body `{ fromBranchId, toBranchId, itemType, itemId, quantity, note? }`. Admin: `fromBranchId` phải = branch của user. Tx atomic: -from, +to, insert transfer + 2 movements (`transfer_out` ref_id=transfer.id, `transfer_in` ref_id=transfer.id). |
| `GET` | `/inventory/transfers` | any | List phiếu; admin scope CN. Filter dateFrom/dateTo. |
| `GET` | `/inventory/transfers/:id` | any | Detail |
| `GET` | `/inventory/movements` | any | Audit log; filter `itemType?`, `itemId?`, `branchId?`, `reason?`, `dateFrom?`, `dateTo?`. Admin scope CN. |

#### Internal service (cho B2)
- `inventoryService.applySaleDeduction({ db, itemType, itemId, branchId, qty, refLeadId, userId })` — caller truyền `db` (D1 connection hoặc batch handle). Implementation **không** mở tx riêng; thay vào đó dùng pattern conditional UPDATE atomic của D1:
  ```sql
  UPDATE inventory SET quantity = quantity - ?, updated_at = ?
  WHERE item_type=? AND item_id=? AND branch_id=? AND quantity >= ?
  ```
  Nếu `changes() === 0` → throw `AppError('OUT_OF_STOCK', { available })` (đọc lại quantity để trả available). Sau đó insert movement (`reason='sale'`, `refType='lead'`, `refId=leadId`). B2 caller có thể gom vào `db.batch([...])` nếu cần atomic với insert đơn hàng.

### 4. Frontend

#### `VehicleModelsAdminPage` (mở rộng)
- Bảng các mẫu xe, mỗi row có expand button.
- Expanded panel: bảng variants (color, sku, priceOverride, active) + nút "Thêm biến thể" + nút edit/delete inline.
- Cột tổng tồn (sum `inventory.quantity` cross-CN) cho mỗi variant để admin nhìn nhanh.
- Form: dialog shadcn theo pattern hiện có.

#### `AccessoriesAdminPage` (mới, route `/admin/accessories`)
- Bảng phụ kiện: SKU, tên, category, basePrice, tổng tồn, active, actions.
- Form CRUD trong dialog.
- Quyền: super_admin, admin.

#### `InventoryPage` (mới, route `/inventory`)
- Filter row: chi nhánh (locked = branch user nếu admin; super_admin có dropdown), loại (xe / phụ kiện / all), search, low-stock toggle.
- Table: SKU | Tên (Klara S — Đen / Mũ bảo hiểm) | Loại | CN | Tồn | Cập nhật cuối | Actions (`+/-`, `Chuyển`).
- Dialog `+/-`: chọn delta (số nguyên), `reason` (`manual_in`/`manual_out`/`adjustment`), note (bắt buộc nếu `adjustment`). Validate `qty + delta >= 0` trước submit.
- Dialog `Chuyển`: prefill `fromBranchId`, chọn `toBranchId`, qty (validate ≤ tồn), note. Submit gọi `POST /inventory/transfers`.
- Quyền: tất cả role thấy được; chỉ super_admin/admin thấy nút `+/-` và `Chuyển`.

#### `InventoryTransfersPage` (mới, route `/inventory/transfers`)
- Bảng phiếu chuyển: createdAt, fromBranch, toBranch, item (SKU + tên), qty, người tạo, note.
- Filter: CN, dateFrom, dateTo.
- Nút "Tạo phiếu chuyển" → cùng dialog như InventoryPage.

#### `InventoryMovementsPage` (mới, route `/inventory/movements`)
- Bảng read-only: createdAt, item, CN, delta, reason, refType+refId, người, note.
- Filter: item, CN, reason, date range.
- Phục vụ audit/tra cứu.

#### Sidebar
Group "Hàng hóa":
- Mẫu xe & biến thể (admin+)
- Phụ kiện (admin+)
- Tồn kho (all roles, action ẩn theo quyền)
- Phiếu chuyển (admin+)
- Lịch sử kho (admin+)

### 5. RBAC & validation

| Action | super_admin | admin (CN X) | marketing | sale |
|---|---|---|---|---|
| CRUD models/variants/accessories | ✅ | ✅ | ❌ | ❌ |
| Xem tồn mọi CN | ✅ | chỉ CN X | chỉ CN X | chỉ CN X |
| Adjust tồn | ✅ mọi CN | chỉ CN X | ❌ | ❌ |
| Tạo phiếu chuyển | ✅ from/to bất kỳ | chỉ from = CN X | ❌ | ❌ |
| Xem audit log | ✅ | chỉ CN X | chỉ CN X | chỉ CN X |

**Validation chính:**
- SKU unique trong từng bảng (variant.sku unique, accessory.sku unique). Không cross-table unique để tránh va chạm namespace.
- DELETE model/variant/accessory: chặn nếu `inventory.quantity > 0` ở bất kỳ CN, hoặc đã referenced từ `lead_purchases`. Chuyển sang soft-delete `active=false` thay vì hard delete.
- `inventory.quantity >= 0` (CHECK constraint + service-level guard).
- `transfer.quantity > 0` và `from != to` (CHECK).
- Concurrent adjust: D1 single-region không chạy nhiều writer cùng lúc trên 1 row, nhưng vẫn nên dùng pattern `UPDATE inventory SET quantity = quantity + ? WHERE ... AND quantity + ? >= 0` để atomic và phát hiện violation qua `changes()`.

### 6. Testing

API integration tests (Miniflare D1, không mock — theo convention):

**Catalog:**
- Create variant: SKU unique enforce, `(modelId, color)` unique enforce.
- Update variant priceOverride: null vs số.
- Delete variant chặn khi còn tồn.
- Tương tự cho accessories.

**Inventory:**
- Adjust: tăng (manual_in), giảm (manual_out), validate non-negative reject 4xx.
- Adjust với role khác CN → 403.
- Transfer happy path: -from, +to, sinh đúng 2 movements + 1 transfer record.
- Transfer khi tồn from < qty → 4xx, không thay đổi data.
- Transfer admin với fromBranch khác CN của user → 403.
- Movement filter theo item/CN/reason/date.
- `applySaleDeduction` thành công + thất bại (out of stock) đều atomic.

**Web tests (vitest):**
- `InventoryPage` ẩn nút `+/-`, `Chuyển` với role marketing/sale.
- Form adjust validate negative.

**E2E (Playwright):**
- Flow: super_admin tạo model → tạo 2 variants → admin CN A nhập 5 tồn → tạo phiếu chuyển sang CN B 2 chiếc → kiểm tra audit log có 3 entries (manual_in, transfer_out, transfer_in) → CN B thấy 2 tồn.

## Risks & Trade-offs

- **Polymorphic inventory không có FK cứng:** chấp nhận để giảm số bảng và unify UI. Validate ở service. Risk thấp với khối lượng nhỏ; orphan rows nếu có sẽ hiện ra trong audit log để cleanup.
- **Phiếu chuyển 1 bước:** không đảm bảo CN nhận đã thực sự nhận xe vật lý. Chấp nhận vì 6 CN cùng dealership, kiểm soát qua audit. Nếu sau cần 2 bước, thêm `status` + endpoint confirm.
- **Không có giá vốn:** báo cáo lợi nhuận sẽ giới hạn. Để D2 (Báo cáo mở rộng).
- **Migration không động `lead_purchases`:** tồn data 2 nguồn (model+color text vs variant) đến khi B2 thay thế. Tạm chấp nhận, có script seed variant đảm bảo nhất quán.
- **Concurrent adjust trên cùng row:** D1 nhỏ thường không gặp, nhưng pattern UPDATE conditional là bắt buộc.

## Migration Order

1. Chạy `pnpm db:generate` sau khi sửa `schema.ts`.
2. Migration `0006` thêm cột `vehicle_models.sku`, `description`, tạo 4 bảng mới + indexes + CHECK.
3. Trong cùng migration: backfill SKU cho models hiện có, seed variants từ `lead_purchases` distinct.
4. `pnpm db:migrate:local` để apply.
5. Triển khai backend modules theo thứ tự: catalog (variants → accessories) → inventory (adjust → transfer → movements).
6. FE pages theo thứ tự: AccessoriesAdminPage → InventoryPage → InventoryTransfersPage → InventoryMovementsPage → mở rộng VehicleModelsAdminPage.

## Open Questions

Không còn — đã chốt qua brainstorming.

## Next Steps

- Spec review loop với `spec-document-reviewer`.
- User review.
- Sang `writing-plans` để chia thành các bước implementation cụ thể.
