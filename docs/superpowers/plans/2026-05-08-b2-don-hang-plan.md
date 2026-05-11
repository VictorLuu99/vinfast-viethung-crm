# B2 — Đơn hàng Implementation Plan

> No commits — leave changes uncommitted.

**Goal:** Orders module với workflow draft→deposited→delivered→completed (+cancelled), inventory side-effects khi delivered, convert-from-quote, auto-cancel cron.

**Spec:** [docs/superpowers/specs/2026-05-08-b2-don-hang-design.md](../specs/2026-05-08-b2-don-hang-design.md)

**Pattern reference:** `apps/api/src/modules/quotes/` cho structure, `apps/api/src/modules/inventory/service.ts:applySaleDeductionService` cho side-effect kho, `apps/api/src/modules/price-policies/service.ts:applyGiftBundleDeduction` cho gifts.

---

## Tasks

### TBO1: Schema + migration 0010
- Add `orders` table to `packages/db/src/schema.ts` per spec (đầy đủ fields, FKs, indexes).
- Re-export `orders`, `OrderRow`, `OrderInsert` in `packages/db/src/index.ts`.
- `pnpm db:generate` → `0010_*.sql`.
- Append CHECK triggers (final_price/deposit/remaining nonneg) cho cả INSERT và UPDATE vào file migration.
- `pnpm db:migrate:local`.
- Verify typecheck.

### TBO2: Shared schemas + status helper
`packages/shared/src/schemas/order.ts`:
- `ORDER_STATUSES = ['draft','deposited','delivered','completed','cancelled']` + `orderStatusSchema` + `OrderStatus`.
- `createOrderInputSchema = z.object({ leadId, variantId, policyIds: z.array(z.string()).default([]), tradeInValue: z.number().int().nonnegative().default(0), depositAmount: z.number().int().nonnegative().default(0), paymentMethod: z.string().nullable().optional(), notes: z.string().max(2000).nullable().optional(), quoteId: z.string().optional() })`.
- `updateOrderInputSchema` (partial subset: depositAmount, paymentMethod, notes only).
- `depositInputSchema = z.object({ depositAmount: z.number().int().positive(), paymentMethod: z.string().optional() })`.
- `deliverInputSchema = z.object({ vin: z.string().min(1).max(50) })`.
- `cancelInputSchema = z.object({ reason: z.string().max(500).optional() })`.
- `canTransition(from, to): boolean` per spec.
- Re-export from `packages/shared/src/schemas/index.ts`.

### TBO3: API module — orders
Create `apps/api/src/modules/orders/{access,repo,service,routes}.ts`. Mount at `/api/v1/orders` in `apps/api/src/app.ts`.

**access.ts:** `listScope(actor)` (sale=createdBy own; admin=branchId own; super_admin/marketing=all). `assertCanViewOrder`, `assertCanMutateOrder`.

**repo.ts:**
- `listOrders(opts)` with leadId/status/branchId/saleId/createdBy/dateFrom/dateTo filters + lead+customer+variant+model joins.
- `getById(id)`, `getByCode`, `getByQuoteId(quoteId)` (for unique check on convert).
- `create(row)`, `update(id, patch)`, `delete(id)`.
- `cancelStaleDrafts(cutoff)` — bulk update returning count.

**service.ts:**
- `listOrdersService`, `getOrderService` (wrap access).
- `createOrderService(deps, input)`:
  - If `input.quoteId`: load quote, assert `status='accepted'`, lead/variant match input. Copy snapshot directly (basePrice, totalDiscount, tradeInValue, finalPrice, giftItems, appliedPolicies, branchId).
  - Else: replicate quote create logic (load lead/variant/model/branch, validate policies applicable, build snapshot via shared helper).
  - Generate code `DH-<branch.code>-<id.slice(-6).upper>`.
  - assignedSaleId = lead.assignedSaleId ?? actor.id. customerId = lead.customerId.
  - depositAmount = input.depositAmount ?? 0. remainingAmount = finalPrice - deposit.
  - Insert with status='draft'.
- `updateOrderService(deps, id, input)`: only `draft`/`deposited`. Recompute remaining if depositAmount changes.
- `depositOrderService(deps, id, input)`: assert status='draft'. Validate depositAmount>0 && ≤finalPrice. Set status='deposited', depositedAt, depositAmount, paymentMethod, remainingAmount=finalPrice-depositAmount.
- `deliverOrderService(deps, id, input)`: assert status='deposited' && vin. Apply variant deduction + gift_bundle deductions (parse appliedPolicies JSON, iterate kind==='gift_bundle'). Update order (vin, status, deliveredAt). Update lead.status='purchased' (use existing leads service or a thin repo call). Update customer.hasPurchased=true.
- `completeOrderService(deps, id)`: deposited→delivered? No — delivered→completed.
- `cancelOrderService(deps, id, input)`: assert status in ('draft','deposited'). Set status='cancelled', cancelledAt, cancelReason.
- `convertQuoteToOrderService(deps, quoteId)`: load quote (use quotes repo), assert status='accepted'. Check no order with same quoteId exists. Build OrderInsert from quote snapshot + lead. Insert.
- `autoCancelStaleDraftsService(deps, cutoff)`: cron entry → repo.cancelStaleDrafts(cutoff) returning count.

**routes.ts:** 8 endpoints + 1 quote-route addition (`/quotes/:id/convert-to-order` — registered in quotes routes for cohesion, calls into orders service).

Wire dependencies: `buildDeps` includes `repo`, `quotesRepo`, `inventoryRepo`, `leadsRepo`, `customersRepo`, `db`, `actor`. Reuse existing repo factories.

### TBO4: Quote → Order convert endpoint
- Add route `POST /quotes/:id/convert-to-order` in `apps/api/src/modules/quotes/routes.ts`. Imports `convertQuoteToOrderService` from orders module. Pass deps (orders repo, quotes repo, db, actor).
- Returns `{ order }`.

### TBO5: Cron wiring
In `apps/api/src/scheduled.ts`, in the `*/15 * * * *` branch:
- Import `autoCancelStaleDraftsService` and `createOrdersRepo`.
- After existing expireQuotes call, add `const ordersCancelled = await autoCancelStaleDraftsService({ repo: createOrdersRepo(db) }, Date.now() - 7*86_400_000)`.
- Append `ordersCancelled` to log JSON.

### TBO6: Tests
`apps/api/src/modules/orders/__tests__/`:
- `crud.test.ts` (5–7 tests):
  - sale creates direct order: snapshot fields populated.
  - admin creates from accepted quote: snapshot copied + quoteId set + uniqueness enforced (second convert rejects).
  - convert quote not in 'accepted' state → BadRequest.
  - update only on draft/deposited.
  - RBAC: sale own only; admin branch only.
- `transitions.test.ts` (5–7 tests):
  - draft → deposited requires depositAmount > 0; sets remaining.
  - deposited → delivered requires vin, decrements variant stock.
  - delivered → completed sets completedAt.
  - cancel from draft/deposited OK; from delivered → reject.
  - invalid transition rejected.
- `deliver-side-effects.test.ts` (3 tests):
  - delivered trừ kho variant + gift accessories (seed inventory + gift_bundle policy).
  - out_of_stock variant → throw, status remains 'deposited'.
  - lead.status updated to 'purchased', customer.hasPurchased=true.
- `cron.test.ts` (2 tests):
  - auto-cancel only acts on `draft` orders >7 days old.
  - deposited orders untouched even if old.

### TBO7: FE — hooks + page
- `apps/web/src/hooks/useOrders.ts`: query (list, get) + mutations (create, update, deposit, deliver, complete, cancel, convertFromQuote).
- `apps/web/src/pages/OrdersPage.tsx`: filter bar, table with conditional action buttons per status, dialogs (create, deposit, deliver-with-VIN, cancel).
- Update `apps/web/src/pages/QuotesPage.tsx`: action button "Tạo đơn hàng" trên quote status='accepted' → calls convert mutation → navigate to /orders.
- Wire route `/orders` in `apps/web/src/router.tsx`.
- Sidebar: thêm "Đơn hàng" entry main group, icon `ShoppingCart` (lucide), roles all.

### TBO8: Final verification
- `pnpm typecheck`.
- `pnpm --filter @crm/api test` (was 265, expect ~280+).
- `pnpm --filter @crm/web build` (sanity).
- `git status` summary — no commits.

---

## Done criteria
- 1 new table + indexes + triggers (migration 0010).
- 9 API endpoints (8 orders + 1 convert on quotes).
- Inventory deduction on deliver (variant + gifts).
- Auto-cancel cron wired.
- FE Orders page with workflow dialogs.
- All tests pass, no commits.
