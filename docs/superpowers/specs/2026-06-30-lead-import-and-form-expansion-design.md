# Lead Import & Add-Lead Form Expansion — Design

**Date:** 2026-06-30
**Status:** Approved (Approach A)

## Goal

Make the lead **xlsx/csv import** and the manual **Add Lead** form cover all columns of the
monthly customer spreadsheet ("DỮ LIỆU KHÁCH HÀNG THÁNG …— VINFAST VIỆT HÙNG"), while
keeping required fields minimal (phone required; name + assigned sale required only in the
manual form). Marketing role can already create leads — this is preserved.

## Spreadsheet → field mapping

| Cột sheet | Field | Trạng thái |
|---|---|---|
| STT | — (số dòng) | bỏ qua |
| NGÀY NHẬN | `lead.receivedAt` | **mới**: cho set khi tạo/import |
| HỌ TÊN | `customer.fullName` | có |
| SĐT | `customer.phone` (required) | có |
| KHU VỰC | `customer.area` | có |
| NGUỒN | `lead.sourceId` | có |
| XE QUAN TÂM | `lead_vehicle_interests[]` + `lead.vehicleNote` | **mới** |
| SALE PHỤ TRÁCH | `lead.assignedSaleId` (gán thủ công; tên sheet làm gợi ý) | có |
| TRẠNG THÁI | `lead.status` | **mới**: cho set khi tạo/import |
| PHÂN CÔNG | `lead.coordinatorName` (text label) | **mới** |
| NGÀY LH GẦN NHẤT | `lead.lastStatusAt` | auto |
| SỐ NGÀY CHƯA CHỐT | computed | n/a |
| GHI CHÚ SALE | `lead.saleNote` | có (import) → thêm vào form |
| GHI CHÚ ADMIN | `lead.adminNote` | có |

## Decisions (from brainstorming)

- **PHÂN CÔNG** = tên người MKT/điều phối đã phân bổ lead → lưu text `coordinatorName`, không map user.
- **XE QUAN TÂM** = cả hai: form chọn multi-select từ danh mục xe; import tự khớp text với tên
  model, phần không khớp lưu vào `vehicleNote`.
- **Import** giữ cả NGÀY NHẬN và TRẠNG THÁI từ sheet (mặc định hôm nay / `uncontacted` nếu trống).
- **Form thủ công** cho phép đặt Trạng thái và Ngày nhận khác mặc định.

## 1. Data model (`packages/db/src/schema.ts`)

Add two nullable columns to `leads`:
- `coordinatorName text` — PHÂN CÔNG label.
- `vehicleNote text` — XE QUAN TÂM free-text remainder (không khớp danh mục).

Generate migration via `pnpm db:generate`, apply with `pnpm db:migrate:local`. Existing
`lead_vehicle_interests` (N-N) and `vehicleModels` tables are reused as-is.

## 2. Shared schema (`packages/shared/src/schemas/lead.ts`)

Extend `createLeadInputSchema`, all new fields **optional**:
```
status:          leadStatusSchema.optional()       // default 'uncontacted'
receivedAt:      z.number().int().positive().optional()
coordinatorName: z.string().max(100).nullable().optional()
vehicleNote:     z.string().max(500).nullable().optional()
saleNote:        z.string().max(2000).nullable().optional()
// existing: vehicleModelIds, adminNote, priority, area, assignToSaleId, branchId
```
Required unchanged: `phone`, `fullName`, `sourceId`.

## 3. API

### create-lead service (`apps/api/src/modules/leads/service.ts`)
- Accept `status`, `receivedAt`, `coordinatorName`, `vehicleNote`, `saleNote`.
- `receivedAt` defaults to `now`; `status` defaults to `'uncontacted'`.
- Derive timestamps consistently for historical rows:
  - `lastStatusAt = receivedAt`
  - if `status !== 'uncontacted'` → `acceptedAt = receivedAt`
  - if `status` ∈ {`purchased`,`lost`} → `closedAt = receivedAt`
  - `assignedAt = receivedAt` when assigned.
- Persist `coordinatorName`, `vehicleNote`, `saleNote`, and `vehicleModelIds` (existing N-N insert path).

### bulk import (`apps/api/src/modules/leads/bulk.ts`)
- Extend `ImportRow` with `status`, `receivedAt`, `coordinatorName`, `vehicleNote`, `vehicleModelIds`.
- Same timestamp-derivation logic as create.
- Validation per row unchanged (phone required, invalid phone → skip with error).
- Keep max 500 rows.

### routes (`apps/api/src/modules/leads/routes.ts`)
- No new endpoints. `POST /leads` and `POST /leads/bulk-import` already exist; they pass the
  widened schema through.

## 4. Web — CreateLeadDialog (`apps/web/src/components/leads/CreateLeadDialog.tsx`)

Add fields (all optional unless noted):
- **Xe quan tâm**: multi-select from `useVehicleModels()` → `vehicleModelIds`. Optional free-text
  `vehicleNote` input for "khác".
- **Ngày nhận**: date input, default today → `receivedAt` (ms epoch).
- **Trạng thái**: select from `STATUS_LABELS` (default Chưa tiếp nhận) → `status`.
- **Phân công**: text input → `coordinatorName`.
- **Ghi chú sale**: textarea → `saleNote`.
- **Ghi chú admin**: textarea → `adminNote`.

Layout: keep dialog compact; group secondary/optional fields. Required markers stay on
SĐT / Họ tên / Sale phụ trách only. Reuse existing duplicate-check behavior.

## 5. Web — ImportLeadsDialog (`apps/web/src/components/leads/ImportLeadsDialog.tsx`)

- Expand `mapColumnName()` to map: Xe quan tâm, Ngày nhận, Trạng thái, Phân công, Sale phụ trách.
- Parse **Ngày nhận**: support Excel serial number and `d/m/yyyy` / `d-m-yyyy` strings → ms epoch.
  Invalid/empty → leave undefined (server defaults to now).
- Parse **Trạng thái**: reverse-map sheet Vietnamese text via `STATUS_LABELS` (normalized,
  accent-insensitive). Unknown → undefined (server defaults `uncontacted`).
- Parse **Xe quan tâm**: split on `/`, `,`, `và`; fuzzy-match each token to vehicle model names
  (normalized). Matched → `vehicleModelIds`; unmatched remainder → `vehicleNote`.
- **Sale phụ trách** sheet text shown as a read-only hint column next to the per-row sale
  dropdown (admin still picks the real user; auto-match not attempted to avoid wrong assignment).
- Preview table gains columns for Trạng thái, Ngày nhận, Xe. Sale assignment flow unchanged.

## Normalization helpers

- Accent-insensitive normalize (`String.normalize('NFD').replace(diacritics).toLowerCase().trim()`)
  used for status reverse-map and vehicle name matching. Place a small `normalizeVi()` util in the
  import dialog (or `apps/web/src/lib`).

## Testing

- **API unit/integration** (Miniflare + real D1):
  - create lead with `status`/`receivedAt`/`coordinatorName`/`vehicleNote`/`vehicleModelIds` → row
    persisted, timestamps derived (purchased → closedAt set).
  - bulk import: row with Vietnamese status text + d/m/yyyy date + vehicle text → correct mapping;
    invalid phone skipped; defaults applied when fields empty.
- **Web**: parse helpers (date parse, status reverse-map, vehicle tokenizer) unit-tested.
- Run `pnpm typecheck`, `pnpm lint`, `pnpm test`.

## Out of scope (YAGNI)

- Generic column-mapping wizard.
- Auto-matching SALE PHỤ TRÁCH text to user accounts.
- Editing NGÀY LH GẦN NHẤT / SỐ NGÀY CHƯA CHỐT (auto/computed).
