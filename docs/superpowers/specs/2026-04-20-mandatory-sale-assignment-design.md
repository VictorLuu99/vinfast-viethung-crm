# Mandatory Sale Assignment for Leads

**Date**: 2026-04-20
**Status**: Approved (pending spec review)

## Problem

Hiện tại lead có thể được tạo mà không gán Sale phụ trách (`assignedSaleId = null`):

- Web "Thêm lead mới" có option `— Chưa gán —`.
- Web "Import Excel" cho phép `defaultSaleId` rỗng và CSV không có cột sale.
- Telegram `/newlead` step 7 yêu cầu chọn nhưng nếu rỗng danh sách thì user kẹt menu.
- Backend (`createLeadService`, `bulkImportLeads`) chấp nhận `null`.

Hệ quả: leads "mồ côi" — không ai chăm, không vào báo cáo workload, không trigger SLA / cảnh báo stale của sale nào.

## Goal

Mọi lead **mới** phải có Sale phụ trách ngay khi tạo, qua **mọi entry-point**. Cung cấp UI cho admin/marketing/super_admin gán Sale cho lead **cũ** đang `null`.

## Non-goals

- Không migrate dữ liệu cũ (legacy `assignedSaleId = null`) — admin sẽ tự xử lý qua UI mới.
- Không đổi flow của role `sale` (vẫn auto-assign bản thân).
- Không đổi quy tắc phân quyền `canAssign` (admin chỉ gán trong branch của mình).

## Architecture

Enforce 3 tầng:

1. **Service backend** — `createLeadService`, `bulkImportLeads` throw / record error nếu thiếu `assignToSaleId` (sau khi xử lý sale-self-assign).
2. **Schema chung** — giữ `assignToSaleId` `nullable().optional()` để role `sale` không phải gửi (backend tự gán). Validation tiếng Việt nằm ở service để message rõ.
3. **3 entry-point UI**:
   - Web `CreateLeadDialog` — bỏ option "Chưa gán", required, default sale ít load nhất.
   - Web `ImportLeadsDialog` — per-row sale select, bulk-fill default, disable Import nếu thiếu.
   - Telegram `/newlead` — đã bắt buộc step 7; thêm guard "không có sale active".

Tận dụng có sẵn:
- `POST /leads/:id/assign` ([apps/api/src/modules/leads/routes.ts:101-106](../../apps/api/src/modules/leads/routes.ts#L101-L106))
- `useAssignLead` hook ([apps/web/src/hooks/useLeads.ts:73-79](../../apps/web/src/hooks/useLeads.ts#L73-L79))
- `assertCanAssign` ([apps/api/src/modules/leads/access.ts:34-37](../../apps/api/src/modules/leads/access.ts#L34-L37))

## Detailed changes

### Backend

**[apps/api/src/modules/leads/service.ts](../../apps/api/src/modules/leads/service.ts)** — `createLeadService`, sau block `actor.role === 'sale'` override (~line 65):

```ts
if (!assignToSaleId) {
  throw new BadRequestError('Lead phải được gán cho một Sale');
}
```

**[apps/api/src/modules/leads/bulk.ts](../../apps/api/src/modules/leads/bulk.ts)** — `bulkImportLeads`, sau block sale-self-assign (~line 65):

```ts
if (!assignToSaleId) {
  result.errors.push({ row: i + 1, phone, error: 'Thiếu Sale phụ trách' });
  result.skipped++;
  continue;
}
```

**[apps/api/src/modules/telegram/handlers/newLead.ts](../../apps/api/src/modules/telegram/handlers/newLead.ts)**:

- `promptAssign` (~line 208): nếu `sales.length === 0` sau fallback, gửi message lỗi và `sessionRepo.clear(chatId)`.
- `nl.confirm` (~line 481-491): bổ sung `!i.assignToSaleId` vào điều kiện thiếu thông tin.

### Web — CreateLeadDialog

**[apps/web/src/components/leads/CreateLeadDialog.tsx](../../apps/web/src/components/leads/CreateLeadDialog.tsx)** (line 148-167):

- Bỏ `<option value="">— Chưa gán —</option>`.
- Đổi label `Sale phụ trách *`.
- Thêm `required` vào `<select>`.
- `useEffect` khi `sales.data` load xong + `!assignToSaleId` + `!isSale` → setAssignToSaleId(sales đầu tiên sort theo `activeLeadCount`).
- Submit guard: `if (!isSale && !assignToSaleId) { setError('Vui lòng chọn Sale phụ trách'); return; }`.

### Web — ImportLeadsDialog

**[apps/web/src/components/leads/ImportLeadsDialog.tsx](../../apps/web/src/components/leads/ImportLeadsDialog.tsx)**:

- State mới: `const [rowSaleIds, setRowSaleIds] = useState<Record<number, string>>({})`.
- Auto-fill khi parse xong + sales loaded: mỗi row map sang sale ít load nhất.
- Đổi UI "Gán Sale mặc định cho tất cả" → behavior mới: chọn → fill xuống tất cả `rowSaleIds`. (Bỏ state riêng `defaultSaleId`.)
- Preview table: thêm cột "Sale" với `<select>` per row, options từ `useSalesWithLoad`, không có empty option.
- Cột "Lỗi": thêm "Thiếu Sale" cho row valid nhưng `rowSaleIds[i]` rỗng (về lý thuyết không xảy ra sau auto-fill, nhưng phòng user clear).
- Submit guard:
  - Lọc valid rows thiếu sale → set error "X dòng chưa chọn Sale phụ trách".
  - Disable button "Import" khi `validCount > 0 && missingSaleCount > 0`.
- Payload: `assignToSaleId: rowSaleIds[i]` (không còn fallback `defaultSaleId || r.assignToSaleId`).

### Web — Assign Sale cho lead cũ

**[apps/web/src/components/leads/LeadDetailDrawer.tsx](../../apps/web/src/components/leads/LeadDetailDrawer.tsx)** (117 dòng):

- Khi `lead.assignedSaleId == null` AND user role ∈ {admin, marketing, super_admin}: hiển thị banner vàng "⚠ Chưa có Sale phụ trách" + button "Gán Sale".
- Click → mở inline `<select>` (sales sort theo workload) + button "Xác nhận" → `useAssignLead(leadId).mutate(saleId)`.
- Khi `assignedSaleId != null`: thêm link nhỏ "Gán lại" cho admin/marketing/super_admin (cùng UI).

**[apps/web/src/components/leads/LeadFilters.tsx](../../apps/web/src/components/leads/LeadFilters.tsx)** + API list:

- Filter "Sale" thêm option "Chưa gán".
- Dùng query param **riêng** `unassigned=1` (không tái sử dụng `saleId` vì `idSchema` sẽ reject sentinel).
- Mở rộng `listLeadsQuerySchema` ([packages/shared/src/schemas/lead.ts:67](../../packages/shared/src/schemas/lead.ts#L67)) thêm `unassigned: z.coerce.boolean().optional()`.
- Mở rộng `listLeads` repo: `WHERE assignedSaleId IS NULL` khi `unassigned=true`.

### Branch scoping cho sale dropdown

Admin chỉ được gán sale cùng branch ([service.ts:71-73](../../apps/api/src/modules/leads/service.ts#L71-L73), [service.ts:174-176](../../apps/api/src/modules/leads/service.ts#L174-L176)). Tránh auto-pick sale branch khác → 400.

**Lựa chọn**: scope ở client (đơn giản hơn, không phải đổi API).

- `useSalesWithLoad` đang trả tất cả sales. Web filter bằng `actor.branchId` ở 3 chỗ: `CreateLeadDialog`, `ImportLeadsDialog`, `LeadDetailDrawer`. Nếu `actor.role === 'admin'`, chỉ giữ sales cùng branch. Marketing/super_admin được toàn bộ.
- Telegram `loadActiveSales(db, branchId)` đã scope đúng ([newLead.ts:81-88](../../apps/api/src/modules/telegram/handlers/newLead.ts#L81-L88)).

### Schema chung

**[packages/shared/src/schemas/lead.ts](../../packages/shared/src/schemas/lead.ts)** — KHÔNG thay đổi. Lý do:

- Role `sale` không gửi `assignToSaleId` (backend tự gán).
- Validation message tiếng Việt nằm ở service tầng tốt hơn ở Zod (Zod sẽ trả message tiếng Anh chung).

## Tests

### API integration ([apps/api/src/__tests__/integration/leads.test.ts](../../apps/api/src/__tests__/integration/leads.test.ts))

- `createLead` admin/marketing không gửi `assignToSaleId` → 400 + message "Lead phải được gán cho một Sale".
- `createLead` role=sale không gửi `assignToSaleId` → 200, lead có `assignedSaleId = actor.id`.
- `bulkImport` CSV có 3 rows, row 2 thiếu `assignToSaleId` → 2 created, 1 in `errors` với message "Thiếu Sale phụ trách".
- `createLead` với `mergeIntoCustomerId` (gộp khách cũ) vẫn yêu cầu `assignToSaleId` — admin/marketing không gửi → 400.
- `POST /leads/:id/assign` lead có `assignedSaleId = null`, admin same branch → 200, activity type=`assigned`.
- `GET /leads?unassigned=1` → trả về chỉ leads có `assignedSaleId IS NULL`.

### Web vitest

- `CreateLeadDialog`: render là admin, sales loaded → submit không chọn sale (clear value programmatically) → hiển thị error, `useCreateLead.mutate` không được gọi.
- `ImportLeadsDialog`: parse mock file, sales loaded → button "Import" disabled khi 1 row sale rỗng; enable khi chọn lại.
- `LeadDetailDrawer`: lead `assignedSaleId = null` + admin → render banner + button "Gán Sale".

### E2E ([e2e/tests/login-to-close-purchase.spec.ts](../../e2e/tests/login-to-close-purchase.spec.ts))

- Smoke: admin tạo lead — verify form có Sale select không chứa "Chưa gán" option, default đã chọn sẵn sale ít load nhất.

## Edge cases

- **No active sales in DB**: cả 3 entry-point cần show error rõ thay vì cho user submit. Web `CreateLeadDialog` & `ImportLeadsDialog` disable submit + message "Chưa có Sale active. Liên hệ admin." Telegram đã xử lý ở `promptAssign`.
- **Admin tạo lead nhưng sale cuối cùng vừa bị deactivate giữa form**: backend reject `Invalid assignee` (đã có ở [service.ts:67-69](../../apps/api/src/modules/leads/service.ts#L67-L69)). UI sẽ hiển thị message lỗi từ `ApiError`.
- **Bulk import 1000 rows**: per-row select trong table dài — vẫn render table giới hạn 100 dòng đầu (đã có), select dùng cùng `useSalesWithLoad` data nên không thêm network.
- **Race condition Telegram**: user đang ở step 7, sale bị deactivate → `nl.confirm` qua backend → `Invalid assignee`. Message lỗi hiện tại đã handle qua `code === 'bad_request'`.

## Out of scope

- Migration cho lead cũ.
- Reassignment workflow phức tạp (vd. handover note, history).
- Quota / load balance tự động.
