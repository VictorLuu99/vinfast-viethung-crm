# A2 — Chính sách giá Implementation Plan

> **No-commit policy:** Do NOT run `git commit`. User reviews/commits manually.

**Goal:** Build price policy module (discount, gift_bundle, trade_in) with target filtering by vehicle_model/variant, time-bounded, branch-scoped, stackable.

**Tech:** Same stack as A1. Migration 0008.

**Spec:** [docs/superpowers/specs/2026-05-08-a2-chinh-sach-gia-design.md](../specs/2026-05-08-a2-chinh-sach-gia-design.md)

---

## Tasks (8 total)

### TA1: Schema + migration

- Edit `packages/db/src/schema.ts`: add `pricePolicies`, `pricePolicyTargets` tables.
- Edit `packages/db/src/index.ts`: re-export + types.
- Run `pnpm db:generate` → `0008_*.sql`.
- Append CHECK trigger for `end_at > start_at` to the SQL.
- Run `pnpm db:migrate:local`.
- Verify `pnpm typecheck` + existing tests pass.

### TA2: Shared Zod schemas

`packages/shared/src/schemas/price-policy.ts`:
- `policyKindSchema = z.enum(['discount', 'gift_bundle', 'trade_in'])`
- `discountPayloadSchema`, `giftBundlePayloadSchema`, `tradeInPayloadSchema`
- `policyPayloadSchema = z.discriminatedUnion('kind', [...])` — but easier: separate schemas, branch-on-kind in service.
- `createPolicyInputSchema`, `updatePolicyInputSchema` (with `targets: [{ itemType, itemId }]`)
- Re-export from `schemas/index.ts`.

### TA3: API module — pricePolicies

Create `apps/api/src/modules/price-policies/{repo,service,routes,access}.ts`. Mount at `/api/v1/price-policies`.

- Repo: `listPolicies`, `getPolicyWithTargets`, `createPolicy` (insert policy + targets in batch), `updatePolicy` (replace targets), `deletePolicy` (cascade), `listApplicable(variantId, branchId, at)` — JOIN through targets, also resolve variant.modelId for parent-model match.
- Service: validate payload by kind (parse JSON before insert), validate dates, scope branchId for admin, RBAC for write actions.
- Routes: 5 endpoints (GET list, GET :id, POST, PATCH, DELETE) + GET /applicable.

### TA4: API tests

Create `apps/api/src/modules/price-policies/__tests__/`:
- `crud.test.ts`: create each kind with valid payload, reject invalid payload, RBAC admin scoping, list filter.
- `applicable.test.ts`: time range filter, branch scope (null = global), target match by variant + by model.
- `delete.test.ts`: cascade targets.

### TA5: Internal hook for gift_bundle deduction

In `apps/api/src/modules/price-policies/service.ts`, add `applyGiftBundleDeduction(...)`. Loop through `payload.items`, call `inventoryService.applySaleDeduction` for each accessory at given branch. If any fails → propagate OUT_OF_STOCK. Document this is for B2 to call when closing an order.

Test: 2 accessories in payload, both get -1 from inventory. Test out-of-stock case rolls back nothing (best-effort: each call atomic individually; if mid-loop fail, prior deductions stay — accept this pragmatically since B2 will call within a higher-level tx wrapper).

### TA6: FE hook

`apps/web/src/hooks/usePricePolicies.ts`:
- `usePricePolicies(filter)` 
- `useCreatePolicy`, `useUpdatePolicy`, `useDeletePolicy`
- Types: `PricePolicy`, `PolicyTarget`, kind-specific payload types.

### TA7: FE page

`apps/web/src/pages/PricePoliciesAdminPage.tsx`:
- Filter row: kind dropdown, active toggle, branch (super_admin), search.
- Table: name, kind label (Vietnamese), date range (formatted), scope, targets count, active badge, actions.
- Create/Edit dialog with kind-specific subforms:
  - Common: name, description, startAt (input type=date), endAt, branchId selector (super_admin only), active.
  - Discount subform: discountType radio + discountValue input.
  - Gift bundle subform: list of {accessory, qty} rows with add/remove.
  - Trade-in subform: minDeduction, maxDeduction, notes.
  - Targets section: 2 multi-select fields (models / variants) — show variant name as `${modelName} - ${color}`.
- Use `useAccessories()` and `useModelsWithVariants()` already from A1.

Wire route in `apps/web/src/router.tsx`. Add sidebar entry to `Sidebar.tsx` (group `admin`, label `Chính sách giá`, icon `Tag` from lucide).

### TA8: Final verification

- `pnpm typecheck` — pass
- `pnpm --filter @crm/api test` — all green
- `pnpm --filter @crm/web build` — pass
- `git status` — show summary, leave uncommitted.

---

## Done criteria

- 2 new DB tables + indexes + trigger.
- 6 API endpoints live and tested.
- `applyGiftBundleDeduction` hook ready for B2.
- 1 FE admin page with kind-specific forms.
- Sidebar entry visible to super_admin + admin.
- All quality gates green.
- No commits.
