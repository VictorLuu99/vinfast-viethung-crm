# B1 — Báo giá Implementation Plan

> No commits — leave changes uncommitted.

**Goal:** Quotes module with snapshot pricing, policy application, status workflow, auto-expire cron.

**Spec:** [docs/superpowers/specs/2026-05-08-b1-bao-gia-design.md](../specs/2026-05-08-b1-bao-gia-design.md)

---

## Tasks

### TB1: Schema + migration 0009

- Add `quotes` table to `packages/db/src/schema.ts` (fields per spec).
- Re-export in `packages/db/src/index.ts`.
- `pnpm db:generate` → `0009_*.sql`.
- Append CHECK trigger for `final_price >= 0` to migration.
- `pnpm db:migrate:local`.
- Verify typecheck + 252 existing tests pass.

### TB2: Shared schemas + status enum

`packages/shared/src/schemas/quote.ts`:
- `quoteStatusSchema = z.enum(['draft', 'sent', 'accepted', 'rejected', 'expired'])`
- `createQuoteInputSchema = z.object({ leadId, variantId, policyIds: z.array(z.string()), tradeInValue: number.nonnegative.default(0), manualGiftItems? (skip in v1), notes?, validUntilDays: number.int.positive.default(7) })`
- `updateQuoteInputSchema = createQuoteInputSchema.partial()`
- Status transition helper: `canTransition(from, to): boolean` returning true for {draft→sent, draft→rejected, sent→accepted, sent→rejected, sent→expired}.

Re-export from index.

### TB3: API module — quotes

Create `apps/api/src/modules/quotes/{access,repo,service,routes}.ts`. Mount at `/api/v1/quotes`.

**access.ts**: `canViewQuote(actor, quote)`, `canMutateQuote(actor, quote)` (creator + admin same branch + super_admin).

**repo.ts**: `listQuotes(opts)`, `getById`, `getByCode`, `create`, `update`, `delete`, `expireDue(now)` for cron.

**service.ts**:
- `createQuoteService(deps, input)`:
  1. Load lead → must exist + actor can access (use existing leads access helpers).
  2. Load variant → must be active.
  3. branchId = lead.branchId.
  4. Generate code: `BG-${branch.code}-${ulid().slice(-6).toUpperCase()}`.
  5. basePrice = variant.priceOverride ?? model.basePrice (load model). If both null → throw BadRequestError("Variant has no price").
  6. Load each policy in `policyIds`: must be active + applicable (overlap time, branch matches null|branchId, target matches variant or its model). If not applicable → BadRequestError.
  7. Compute totalDiscount: for each `discount` policy, apply payload (percent of basePrice or fixed amount). Sum.
  8. Build giftItems: collect from each `gift_bundle` policy's items. Resolve accessory name+sku for snapshot.
  9. tradeInValue: from input, default 0. If any `trade_in` policy ticked, validate `min ≤ tradeInValue ≤ max`.
  10. finalPrice = max(0, basePrice - totalDiscount - tradeInValue).
  11. validUntil = now + (validUntilDays ?? 7) * 86400_000.
  12. Insert quote with status='draft'.
- `transitionQuoteService(deps, id, target)`: load, check `canTransition(quote.status, target)`, set new status + decided_at/sent_at as applicable.
- `expireDueQuotesService(deps, now)`: cron entry — call repo.expireDue(now).

**routes.ts**: 8 endpoints (list, get, create, update, send, accept, reject, delete). Use `requireRole('super_admin', 'admin', 'marketing', 'sale')` for read; `requireRole('super_admin', 'admin', 'sale')` for write.

### TB4: Tests

`apps/api/src/modules/quotes/__tests__/`:

- `crud.test.ts` (5–7 tests):
  - sale creates quote → snapshot fields populated correctly with discount applied.
  - rejects creation when variant has no price.
  - rejects creation when policy not applicable.
  - sale can only see own quotes; admin can see all in branch; super_admin all.
  - update only works on draft status.
  - delete only works on draft status.

- `transitions.test.ts` (4–5 tests):
  - draft → sent: sets sent_at.
  - sent → accepted: sets decided_at.
  - sent → rejected: sets decided_at.
  - reject invalid: accepted → sent.
  - non-creator + non-admin can't transition.

- `expire.test.ts` (1–2 tests):
  - manually invoke `expireDueQuotesService(deps, now)`: quote with `status=sent AND validUntil<now` becomes expired; others untouched.

### TB5: Cron wiring

In `apps/api/src/scheduled.ts` (or equivalent), add a new cron handler block. Existing crons run on intervals via wrangler.toml. Add the expire-quotes call to one of them — most natural to the 15-min stale lead cron. Just import and call after the existing handlers.

Verify wrangler.toml already lists the appropriate cron trigger; no new cron schedule needed (reuse existing 15-min trigger).

### TB6: FE hook + page

`apps/web/src/hooks/useQuotes.ts` — query hooks + mutations for create, update, send, accept, reject, delete.

`apps/web/src/pages/QuotesPage.tsx`:
- Filter bar: status, branch (super_admin only), sale (admin+ shows dropdown of own-branch sales).
- Table with status-conditional action buttons.
- Create dialog flow per spec: lead autocomplete → variant select → policy preview (call `/price-policies/applicable`) → tick policies → trade-in input → live preview of finalPrice → save.
- Detail dialog: show snapshot fully. Action buttons by status.

Wire route `/quotes` in `router.tsx`. Sidebar "Báo giá" group `main`, icon `FileText`, all roles.

### TB7: Final verification

- `pnpm typecheck`
- `pnpm --filter @crm/api test` — was 252, now ~262.
- `pnpm --filter @crm/web build`
- `git status` — show summary.

---

## Done criteria

- 1 new table + indexes + trigger.
- 8 API endpoints + auto-expire cron hook.
- FE Quotes page with create flow (live preview pricing).
- All tests pass, no commits.
