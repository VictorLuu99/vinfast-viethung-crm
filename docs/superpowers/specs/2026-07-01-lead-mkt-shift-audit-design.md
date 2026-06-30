# Lead: MKT phụ trách, Ca ngày/tối & Lịch sử cập nhật — Design

**Date:** 2026-07-01
**Branch:** feat/lead-import-form-expansion
**Status:** Approved (design)

## Mục tiêu

1. Khi thêm Lead mới, có thêm cột **MKT phụ trách** (người marketing chịu trách nhiệm lead).
2. Thêm cột **Ca ngày / Ca tối** cho mỗi lead; dữ liệu cũ mặc định = **ca ngày**.
3. **MKT (role `marketing`)** có quyền cập nhật **tất cả** thông tin của lead (sale phụ trách, MKT phụ trách, trạng thái pipeline, nguồn, ưu tiên, ca, ghi chú… **kể cả chốt mua**).
4. **Lưu lịch sử cập nhật**: mỗi thay đổi trên lead được ghi vào `lead_activities` để xem lại sau (ai đổi gì, từ giá trị nào sang giá trị nào, lúc nào).

## Bối cảnh hiện trạng (đã khảo sát code)

- `leads.coordinatorName` (text, cột "PHÂN CÔNG") đã tồn tại — nhãn text mô tả người MKT/điều phối đã phân bổ lead. **Giữ nguyên** cho dữ liệu lịch sử; **không** dùng làm "MKT phụ trách" mới.
- `lead_activities` đã là audit trail. Các luồng `assign` / `status` / `priority` / `accept` / `close-purchase` đã ghi activity. **Lỗ hổng**: `updateLeadInfoService` (PATCH `/leads/:id`) hiện **không ghi activity nào**.
- `access.ts`: `canChangeStatus` trả `false` cho marketing; `canEditLeadInfo` và `canAssign` đã `true` cho marketing. `acceptLeadService` chặn marketing tường minh.
- UI hiện chưa có form "sửa thông tin lead" đầy đủ; `LeadDetailDrawer` chỉ lộ control đổi trạng thái / ghi chú / gán sale, và chỉ cho `canUpdate` (super_admin / admin cùng chi nhánh / sale phụ trách — **không** gồm marketing).

## Quyết định thiết kế (đã chốt với người dùng)

1. **MKT phụ trách** = trường có cấu trúc `assignedMktId` (FK `users.id`, role=marketing), tách biệt `coordinatorName`.
2. **MKT toàn quyền** kể cả chốt mua.
3. Hai trường mới hiển thị ở: **form thêm lead + drawer chi tiết + bộ lọc danh sách**.

## 1. Schema (`packages/db/src/schema.ts` + migration)

Bảng `leads` thêm:

```ts
assignedMktId: text('assigned_mkt_id').references(() => users.id),   // nullable — MKT phụ trách
shift: text('shift').notNull().default('day'),                       // 'day' | 'night'
```

Index mới: `idx_leads_mkt` trên `assignedMktId`. (Filter theo `shift` đi kèm các filter sẵn có; thêm index `idx_leads_shift` nếu cần — đánh giá khi triển khai, không bắt buộc.)

**Migration:** chạy `pnpm db:generate` rồi chỉnh SQL để:
- `assigned_mkt_id` cho phép NULL.
- `shift` `NOT NULL DEFAULT 'day'`; backfill toàn bộ lead hiện có = `'day'` (đảm bảo bởi DEFAULT khi ADD COLUMN trên SQLite — mọi hàng cũ nhận `'day'`).

## 2. Shared (`packages/shared`)

- `enums.ts`: `SHIFTS = ['day','night'] as const`; type `Shift`. Bổ sung activity types: `mkt_assigned`, `shift_changed`, `info_updated` vào `ACTIVITY_TYPES`. (Gộp đổi nguồn vào `info_updated` thay vì type `source_changed` riêng — bớt phình type & logic render.)
- `schemas/lead.ts`:
  - `shiftSchema = z.enum(SHIFTS)`.
  - `leadSchema`: thêm `assignedMktId: idSchema.nullable()`, `shift: shiftSchema`.
  - `createLeadInputSchema`: thêm `assignedMktId: idSchema.nullable().optional()`, `shift: shiftSchema.default('day')`.
  - `updateLeadInfoInputSchema`: thêm `assignedMktId: idSchema.nullable().optional()`, `shift: shiftSchema.optional()`, `assignedSaleId: idSchema.nullable().optional()`, `saleNote: z.string().max(2000).nullable().optional()`. (Giữ các trường hiện có: `fullName`, `area`, `sourceId`, `vehicleModelIds`, `priority`, `adminNote`.)
  - `listLeadsQuerySchema`: thêm `mktId: idSchema.optional()`, `shift: shiftSchema.optional()`.
- **Bulk import dùng schema RIÊNG**: `importRowSchema` định nghĩa inline trong `apps/api/src/modules/leads/routes.ts:85-99` (KHÔNG dùng `createLeadInputSchema`). Phải mở rộng schema inline đó **và** interface `ImportRow` trong `bulk.ts` để nhận `assignedMktId`, `shift` — dễ sót nếu chỉ sửa shared.

## 3. Quyền MKT (`apps/api/src/modules/leads/access.ts` + service)

- `canChangeStatus`: thêm `if (actor.role === 'marketing') return true;` (toàn chi nhánh, như super_admin). ⇒ `canClosePurchase` tự động `true` cho marketing ⇒ marketing chốt mua được ở **mọi chi nhánh** (đúng ý "MKT toàn quyền").
- `acceptLeadService`: bỏ nhánh chặn `'Marketing không thể tiếp nhận lead'`. ⇒ marketing **tiếp nhận lead được** (đây là thay đổi hành vi chủ ý, ngoài "status + close-purchase").
- `assignedMktId` chỉ được set bởi `super_admin` / `admin` (cùng chi nhánh lead) / `marketing`. Validate giá trị: user tồn tại, `role==='marketing'`, `active===true`; cho phép `null` (gỡ MKT).
- **Lưu ý chủ ý — gán lại sale di chuyển chi nhánh lead**: `assignLeadService` ghi đè `lead.branchId = sale.branchId` (service.ts:224). Marketing gán lead cho sale chi nhánh khác ⇒ lead chuyển chi nhánh. Đây là hành vi chấp nhận được với "MKT toàn quyền"; ghi nhận rõ.

## 4. Logging — "lưu lại Log update"

Sửa `updateLeadInfoService` để **mỗi field thay đổi** ghi 1 dòng `lead_activities` (`fromValue`/`toValue` JSON; so sánh giá trị cũ trước khi ghi, không ghi khi không đổi):

| Field đổi | activity type | from/to |
|---|---|---|
| `assignedMktId` | `mkt_assigned` | `{ mktId, name }` |
| `assignedSaleId` | `reassigned` / `assigned` (đã có) | **Ủy quyền HOÀN TOÀN cho `assignLeadService`** — KHÔNG ghi `assignedSaleId` vào `leadPatch` cục bộ (tránh double-write) và để chính `assignLeadService` lo activity + emit. |
| `shift` | `shift_changed` | `{ shift }` |
| `sourceId` | `info_updated` | `content`: `"Đổi nguồn"` (kèm from/to id nếu muốn) |
| `priority` | `priority_changed` (đã có) | `{ priority }` |
| `fullName`/`area`/`adminNote`/`saleNote`/`vehicleModelIds` | `info_updated` | `content`: mô tả field đã đổi (vd `"Đổi họ tên"`) |

**Mở rộng type signature service:** `updateLeadInfoService` hiện type `patch` chỉ gồm `fullName/area/sourceId/vehicleModelIds/priority/adminNote` (service.ts:381-388). Phải nới type này để gồm `assignedMktId`, `shift`, `assignedSaleId`, `saleNote` — không chỉ sửa Zod schema.

**Quan hệ với endpoint chuyên biệt:** `priority` và `adminNote`/`saleNote` vẫn có endpoint riêng (`/priority`, `/note`). Khi cho PATCH cũng xử lý các field này, cùng một `activity type` được ghi từ 2 đường. Chấp nhận được; để logic ghi nhất quán, tách 1 helper ghi-activity-theo-field dùng chung cho cả PATCH (không refactor `/priority`, `/note` trong phạm vi này).

**`ActivityTimeline.tsx` (web) — cần đổi data-shape:** interface `Activity` cục bộ hiện CHỈ khai báo `userDisplayName/type/content/createdAt` (thiếu `fromValue`/`toValue`). Phải thêm `fromValue?: string | null; toValue?: string | null`. API `listActivities` đã trả sẵn 2 field này (repo.ts:70-86) — không sửa API. Render: `JSON.parse(fromValue/toValue)` rồi hiển thị dễ đọc theo type (shift→"Ca ngày"/"Ca tối"; status→nhãn; priority→nhãn; mkt→`name`). Thêm nhãn VI cho `mkt_assigned`, `shift_changed`, `info_updated`.

**Lưu ý kiến trúc:** trạng thái pipeline và gán sale vẫn đi qua endpoint chuyên biệt (`/status`, `/assign`) để giữ business rule (không đổi lead đã đóng, không quay lại `uncontacted`, ràng buộc branch, emit Telegram/push). `updateLeadInfoService` xử lý phần "thông tin" + `assignedMktId` + `shift`; nếu patch có `assignedSaleId` thì **gọi `assignLeadService` và loại field này khỏi `leadPatch`** để không nhân đôi quy tắc/ghi.

## 5. API + Service

- `createLeadService` & `bulk.ts`: nhận `assignedMktId` (validate marketing) và `shift` (default `'day'`); ghi vào `insertLead`. Khi tạo có MKT → ghi activity `mkt_assigned`.
- `repo.ts`:
  - `list()` filter thêm `mktId` (`eq(leads.assignedMktId, …)`) và `shift`.
  - `listActivities` đã trả đủ field; không đổi.
  - `getLeadDetail` trả `lead` đã gồm cột mới (tự động qua `select`).
- `updateLeadInfoService`: validate + apply + log như mục 4.

## 6. Web UI

- Hook mới `useMarketingUsers()` — gọi thẳng `GET /users?role=marketing&active=true` (endpoint đã hỗ trợ: routes cho phép super_admin/admin/marketing; repo lọc role+active). **Không** lấy toàn bộ rồi lọc client.
- **CreateLeadDialog**: dropdown "MKT phụ trách" (option trống = không gán) + chọn "Ca" (ca ngày mặc định / ca tối). Gửi `assignedMktId`, `shift` trong payload.
- **LeadDetailDrawer**: panel **"Sửa thông tin"** hiện khi `canEditLeadInfo` (gồm marketing): sửa MKT phụ trách, ca, nguồn, ưu tiên, sale phụ trách, ghi chú → PATCH. Marketing nay cũng thấy `StatusChangePopover` / `ClosePurchaseDialog` (nới `canUpdate` để gồm marketing). **Hệ quả**: `canUpdate` cũng gate nút "Tiếp nhận" (LeadDetailDrawer.tsx:147) ⇒ marketing sẽ thấy nút Tiếp nhận — nhất quán với việc bỏ chặn ở `acceptLeadService` (§3).
- **LeadFilters + LeadList**: filter theo **MKT** và **Ca**; hiển thị badge/cột MKT + ca trong danh sách.

## 7. Test

**API (Miniflare + D1 thật):**
- Marketing đổi status / close-purchase / accept / gán sale / gán MKT → thành công.
- Gán `assignedMktId` = user không phải marketing (hoặc inactive) → 400.
- Mỗi loại update sinh đúng 1 activity với `fromValue`/`toValue`.
- Tạo lead với `shift` mặc định = `'day'`; truyền `'night'` lưu đúng.
- **Migration backfill**: lead tồn tại TRƯỚC migration đọc lại `shift === 'day'` (không chỉ test lead mới tạo sau migration).
- Filter list theo `mktId` và `shift`.

**Web:**
- CreateLeadDialog gửi `assignedMktId` + `shift`.
- ActivityTimeline render `from → to` cho type mới.
- LeadDetailDrawer hiện panel sửa cho marketing.

## YAGNI / phạm vi loại trừ

- Không migrate `coordinatorName` → `assignedMktId` (giữ song song; coordinatorName là dữ liệu lịch sử text).
- Không thêm báo cáo/KPI theo MKT hay theo ca (ngoài phạm vi; chỉ thêm filter).
- Không thêm index `shift` trừ khi đo thấy cần.
