# A1 — Hàng hóa mở rộng Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

> **No-commit policy (user preference):** Do NOT run `git commit` or `git add -A && git commit`. After each task, leave changes staged or unstaged for the user to review. Replace any "commit" step with a "verify" step. The user will commit at their own granularity.

**Goal:** Add catalog variants (color), independent accessories, and a polymorphic per-branch inventory module with audit log + 1-step transfers — the foundation for future Quote/Order modules.

**Architecture:** Extend existing `catalog` module for variants/accessories CRUD; create new `inventory` module (`routes.ts`, `repo.ts`, `service.ts`, `access.ts`, `types.ts`). DB schema additions: 4 new tables (`vehicle_variants`, `accessories`, `inventory`, `inventory_movements`, `inventory_transfers`) + 2 new columns on `vehicle_models`. Frontend adds 4 new pages plus a nested variants editor in the existing `VehicleModelsAdminPage`. RBAC: super_admin full, admin scoped to own branch, marketing/sale read-only.

**Tech Stack:** Cloudflare Workers + Hono, D1 (SQLite) + Drizzle ORM, Miniflare for API integration tests, React 18 + Vite + TanStack Router/Query + Tailwind/shadcn, Vitest for unit tests, Playwright for e2e.

**Spec:** [docs/superpowers/specs/2026-05-08-a1-hang-hoa-mo-rong-design.md](../specs/2026-05-08-a1-hang-hoa-mo-rong-design.md)

---

## Task Map

| Phase | Tasks | Files |
|---|---|---|
| 1. Schema & migration | T1–T3 | `packages/db/src/schema.ts`, `packages/db/src/migrations/0006_*.sql`, `packages/db/src/index.ts` |
| 2. Shared Zod schemas | T4 | `packages/shared/src/schemas/{variant,accessory,inventory}.ts`, `packages/shared/src/schemas/index.ts`, `packages/shared/src/enums.ts` |
| 3. Catalog ext: variants | T5–T7 | `apps/api/src/modules/catalog/{repo,service,routes}.ts`, `apps/api/src/modules/catalog/__tests__/variants.test.ts` |
| 4. Catalog ext: accessories | T8–T9 | same as above + `accessories.test.ts` |
| 5. Inventory module: scaffold | T10 | `apps/api/src/modules/inventory/{types,access,repo,service,routes}.ts`, wire in `apps/api/src/app.ts` |
| 6. Inventory: read APIs | T11 | `apps/api/src/modules/inventory/{repo,service,routes}.ts`, `__tests__/list.test.ts` |
| 7. Inventory: adjust | T12 | + `__tests__/adjust.test.ts` |
| 8. Inventory: transfers | T13 | + `__tests__/transfer.test.ts` |
| 9. Inventory: movements log | T14 | + `__tests__/movements.test.ts` |
| 10. Inventory: applySaleDeduction (B2 hook) | T15 | + `__tests__/sale-deduction.test.ts` |
| 11. Frontend: variants editor | T16–T17 | `apps/web/src/pages/VehicleModelsAdminPage.tsx`, `apps/web/src/hooks/useVariants.ts` (optional) |
| 12. Frontend: AccessoriesAdminPage | T18 | `apps/web/src/pages/AccessoriesAdminPage.tsx`, router |
| 13. Frontend: InventoryPage | T19–T20 | `apps/web/src/pages/InventoryPage.tsx`, router |
| 14. Frontend: TransfersPage | T21 | `apps/web/src/pages/InventoryTransfersPage.tsx`, router |
| 15. Frontend: MovementsPage | T22 | `apps/web/src/pages/InventoryMovementsPage.tsx`, router |
| 16. Sidebar grouping | T23 | `apps/web/src/components/layout/Sidebar.tsx` |
| 17. E2E + manual smoke | T24 | `e2e/tests/inventory.spec.ts` |

---

## Phase 1 — Schema & migration

### Task T1: Update Drizzle schema (no migration yet)

**Files:**
- Modify: `packages/db/src/schema.ts` (append new tables, add 2 cols to `vehicle_models`)
- Modify: `packages/db/src/index.ts` (re-export new tables + types)

- [ ] **Step 1: Add new columns to `vehicle_models`**

In `packages/db/src/schema.ts`, locate the `vehicleModels` definition (around line 65) and replace with:

```ts
export const vehicleModels = sqliteTable('vehicle_models', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  category: text('category'),
  basePrice: integer('base_price'),
  sku: text('sku').unique(),                // NEW — backfilled from name
  description: text('description'),         // NEW
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
});
```

- [ ] **Step 2: Append `vehicle_variants` table after `vehicleModels`**

```ts
export const vehicleVariants = sqliteTable(
  'vehicle_variants',
  {
    id: text('id').primaryKey(),
    modelId: text('model_id').notNull().references(() => vehicleModels.id),
    color: text('color').notNull(),
    sku: text('sku').notNull().unique(),
    priceOverride: integer('price_override'),
    sortOrder: integer('sort_order').notNull().default(0),
    active: integer('active', { mode: 'boolean' }).notNull().default(true),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    uniqVariant: uniqueIndex('uniq_variant_model_color').on(t.modelId, t.color),
    idxVariantModel: index('idx_variant_model').on(t.modelId),
  }),
);
```

- [ ] **Step 3: Append `accessories` table**

```ts
export const accessories = sqliteTable('accessories', {
  id: text('id').primaryKey(),
  sku: text('sku').notNull().unique(),
  name: text('name').notNull(),
  category: text('category'),
  basePrice: integer('base_price').notNull(),
  description: text('description'),
  active: integer('active', { mode: 'boolean' }).notNull().default(true),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});
```

- [ ] **Step 4: Append `inventory` table (polymorphic)**

```ts
export const inventory = sqliteTable(
  'inventory',
  {
    itemType: text('item_type').notNull(),       // 'vehicle_variant' | 'accessory'
    itemId: text('item_id').notNull(),
    branchId: text('branch_id').notNull().references(() => branches.id),
    quantity: integer('quantity').notNull().default(0),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.itemType, t.itemId, t.branchId] }),
    idxBranchType: index('idx_inv_branch_type').on(t.branchId, t.itemType),
  }),
);
```

> Note: The `CHECK (quantity >= 0)` constraint is added directly in the SQL migration — Drizzle does not generate CHECK constraints from the schema definition.

- [ ] **Step 5: Append `inventory_movements` table**

```ts
export const inventoryMovements = sqliteTable(
  'inventory_movements',
  {
    id: text('id').primaryKey(),
    itemType: text('item_type').notNull(),
    itemId: text('item_id').notNull(),
    branchId: text('branch_id').notNull().references(() => branches.id),
    delta: integer('delta').notNull(),
    reason: text('reason').notNull(), // enum InventoryReason
    refType: text('ref_type'),
    refId: text('ref_id'),
    userId: text('user_id').notNull().references(() => users.id),
    note: text('note'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxMvItemCreated: index('idx_mv_item_created').on(t.itemType, t.itemId, t.createdAt),
    idxMvBranchCreated: index('idx_mv_branch_created').on(t.branchId, t.createdAt),
  }),
);
```

- [ ] **Step 6: Append `inventory_transfers` table**

```ts
export const inventoryTransfers = sqliteTable(
  'inventory_transfers',
  {
    id: text('id').primaryKey(),
    fromBranchId: text('from_branch_id').notNull().references(() => branches.id),
    toBranchId: text('to_branch_id').notNull().references(() => branches.id),
    itemType: text('item_type').notNull(),
    itemId: text('item_id').notNull(),
    quantity: integer('quantity').notNull(),
    note: text('note'),
    createdBy: text('created_by').notNull().references(() => users.id),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxXferFromCreated: index('idx_xfer_from_created').on(t.fromBranchId, t.createdAt),
    idxXferToCreated: index('idx_xfer_to_created').on(t.toBranchId, t.createdAt),
  }),
);
```

- [ ] **Step 7: Re-export new tables + types in `packages/db/src/index.ts`**

Add to the named-export list (after `telegramUpdateDedup`):

```ts
export {
  ...,
  vehicleVariants,
  accessories,
  inventory,
  inventoryMovements,
  inventoryTransfers,
} from './schema.js';
```

Add type exports at the bottom:

```ts
import {
  vehicleVariants as vehicleVariantsTable,
  accessories as accessoriesTable,
  inventory as inventoryTable,
  inventoryMovements as inventoryMovementsTable,
  inventoryTransfers as inventoryTransfersTable,
} from './schema.js';

export type VehicleVariantRow = typeof vehicleVariantsTable.$inferSelect;
export type VehicleVariantInsert = typeof vehicleVariantsTable.$inferInsert;
export type AccessoryRow = typeof accessoriesTable.$inferSelect;
export type AccessoryInsert = typeof accessoriesTable.$inferInsert;
export type InventoryRow = typeof inventoryTable.$inferSelect;
export type InventoryInsert = typeof inventoryTable.$inferInsert;
export type InventoryMovementRow = typeof inventoryMovementsTable.$inferSelect;
export type InventoryMovementInsert = typeof inventoryMovementsTable.$inferInsert;
export type InventoryTransferRow = typeof inventoryTransfersTable.$inferSelect;
export type InventoryTransferInsert = typeof inventoryTransfersTable.$inferInsert;
```

- [ ] **Step 8: Verify TypeScript compiles**

Run: `pnpm typecheck`
Expected: PASS for `@crm/db`. May fail in api/web if anything references the old `vehicleModels` shape — that's normal; we'll fix in subsequent tasks.

---

### Task T2: Generate Drizzle migration & add CHECK constraints + backfill

**Files:**
- Create: `packages/db/src/migrations/0006_<name>.sql` (auto-generated; rename if needed)
- Create: `packages/db/src/migrations/meta/0006_snapshot.json` (auto)
- Modify: `packages/db/src/migrations/meta/_journal.json` (auto)

- [ ] **Step 1: Generate migration**

Run: `pnpm db:generate`
Expected: New file `packages/db/src/migrations/0006_*.sql` is created with `CREATE TABLE` for all 4 new tables, `ALTER TABLE vehicle_models ADD COLUMN sku`, `ADD COLUMN description`, and indexes.

> If the generator complains about adding `UNIQUE` to a non-empty `vehicle_models.sku` column, the SQL will use a multi-statement approach (add nullable col → set → add unique index). That's fine — the SKU backfill in step 3 happens before the unique index is enforced on populated data.

- [ ] **Step 2: Add CHECK constraints to the migration SQL**

Open the generated `0006_*.sql`. Append CHECK constraints to the bottom (post-CREATE-TABLE):

```sql
--> statement-breakpoint
-- Quantity must never be negative
CREATE TRIGGER trg_inv_qty_nonneg
BEFORE UPDATE OF quantity ON inventory
FOR EACH ROW WHEN NEW.quantity < 0
BEGIN SELECT RAISE(ABORT, 'inventory.quantity must be >= 0'); END;
--> statement-breakpoint
CREATE TRIGGER trg_inv_qty_nonneg_ins
BEFORE INSERT ON inventory
FOR EACH ROW WHEN NEW.quantity < 0
BEGIN SELECT RAISE(ABORT, 'inventory.quantity must be >= 0'); END;
--> statement-breakpoint
-- Movement delta cannot be zero
CREATE TRIGGER trg_mv_delta_nonzero
BEFORE INSERT ON inventory_movements
FOR EACH ROW WHEN NEW.delta = 0
BEGIN SELECT RAISE(ABORT, 'inventory_movements.delta must be != 0'); END;
--> statement-breakpoint
-- Transfer quantity > 0 and from != to
CREATE TRIGGER trg_xfer_validate
BEFORE INSERT ON inventory_transfers
FOR EACH ROW WHEN NEW.quantity <= 0 OR NEW.from_branch_id = NEW.to_branch_id
BEGIN SELECT RAISE(ABORT, 'inventory_transfers: quantity > 0 and from != to'); END;
```

> Why triggers vs `CHECK` table-constraint: D1 / SQLite `CREATE TABLE ... CHECK (...)` supports per-row checks but cannot reference other tables. Triggers give the same enforcement and survive Drizzle regeneration without needing schema-side declarations.

- [ ] **Step 3: Add backfill statements to migration SQL**

Append at the bottom of the migration:

```sql
--> statement-breakpoint
-- Backfill vehicle_models.sku from name (uppercase, dash-separated, ASCII)
-- Removes Vietnamese diacritics via REPLACE chains; idempotent for ASCII names.
UPDATE vehicle_models SET sku = UPPER(
  REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(REPLACE(
    name,
    'à','a'),'á','a'),'ả','a'),'ã','a'),'ạ','a'),'ă','a'),'â','a'),
    'đ','d'),'è','e'),'é','e'),' ','-'),'_','-')
) WHERE sku IS NULL;
-- Note: the above handles common cases for VinFast model names (Klara, Feliz, Theon, Evo, etc.).
-- For richer normalization, a one-time backfill script can be run post-migration if needed.
```

> If existing seed model names contain other diacritics not covered above, run `pnpm db:seed:local` after migration to view them, then add to the REPLACE chain. See spec §2 backfill rules.

- [ ] **Step 4: Add variant-from-purchases backfill**

Append:

```sql
--> statement-breakpoint
-- Seed vehicle_variants for each distinct (vehicleModelId, color) found in lead_purchases
-- with non-empty color. SKU = <MODEL_SKU>-<COLOR_SLUG>. Skips on conflict (idempotent).
INSERT OR IGNORE INTO vehicle_variants (id, model_id, color, sku, price_override, sort_order, active, created_at, updated_at)
SELECT
  lower(hex(randomblob(13))) AS id,
  lp.vehicle_model_id,
  -- normalize color: trim, simple capitalize-style (preserve as-is since complex SQL casing is brittle)
  TRIM(lp.color) AS color,
  vm.sku || '-' || UPPER(REPLACE(REPLACE(TRIM(lp.color),' ','-'),'_','-')) AS sku,
  NULL AS price_override,
  0 AS sort_order,
  1 AS active,
  strftime('%s','now') * 1000 AS created_at,
  strftime('%s','now') * 1000 AS updated_at
FROM (
  SELECT DISTINCT vehicle_model_id, color FROM lead_purchases
  WHERE color IS NOT NULL AND TRIM(color) != ''
) lp
JOIN vehicle_models vm ON vm.id = lp.vehicle_model_id;
```

> SQLite `INSERT OR IGNORE` makes this safe to re-run. The unique index `(model_id, color)` prevents duplicates if the migration is re-applied.

- [ ] **Step 5: Apply migration locally**

Run: `pnpm db:migrate:local`
Expected: Output mentions `0006_*` applied, no errors.

- [ ] **Step 6: Verify in local D1**

Run: `pnpm --filter @crm/db exec wrangler d1 execute crm-vfvh-local --local --command "SELECT sql FROM sqlite_master WHERE name IN ('vehicle_variants','accessories','inventory','inventory_movements','inventory_transfers');"`
(adjust DB name if `wrangler.toml` differs — likely `vinfast-viethung-crm` or similar; check `apps/api/wrangler.toml`)

Expected: Returns 5 rows (the 5 new tables).

Run: `... --command "SELECT name, sku FROM vehicle_models WHERE sku IS NOT NULL LIMIT 5;"`
Expected: Existing models now have `sku` filled.

---

### Task T3: Update test seed if needed

**Files:**
- Read: `packages/db/src/seeds/test.ts` and `seeds/minimal.ts` — confirm whether they reference `vehicle_models` columns that changed.

- [ ] **Step 1: Check seed compatibility**

Run: `grep -n "vehicleModels\|vehicle_models" packages/db/src/seeds/*.ts`
Expected: If seeds insert into `vehicle_models`, no `sku`/`description` columns are required (both nullable), so no change needed.

- [ ] **Step 2: Verify migration applies cleanly during tests**

Run: `pnpm --filter @crm/api test -- --run leads`
Expected: Existing tests still pass — the new tables are created but unused by current tests.

---

## Phase 2 — Shared Zod schemas

### Task T4: Add shared schemas + enums for variants, accessories, inventory

**Files:**
- Create: `packages/shared/src/schemas/variant.ts`
- Create: `packages/shared/src/schemas/accessory.ts`
- Create: `packages/shared/src/schemas/inventory.ts`
- Modify: `packages/shared/src/schemas/index.ts` (re-export)
- Modify: `packages/shared/src/enums.ts` (add `ItemType`, `InventoryReason`)

- [ ] **Step 1: Add enums**

Append to `packages/shared/src/enums.ts`:

```ts
export const ITEM_TYPES = ['vehicle_variant', 'accessory'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const INVENTORY_REASONS = [
  'manual_in',
  'manual_out',
  'transfer_in',
  'transfer_out',
  'sale',
  'adjustment',
] as const;
export type InventoryReason = (typeof INVENTORY_REASONS)[number];
```

- [ ] **Step 2: Variant schema**

Create `packages/shared/src/schemas/variant.ts`:

```ts
import { z } from 'zod';

export const createVariantInputSchema = z.object({
  color: z.string().min(1).max(50),
  sku: z.string().min(1).max(50).regex(/^[A-Z0-9-]+$/, 'SKU must be uppercase A-Z 0-9 -'),
  priceOverride: z.number().int().nonnegative().nullable().optional(),
  sortOrder: z.number().int().nonnegative().default(0),
  active: z.boolean().default(true),
});
export type CreateVariantInput = z.infer<typeof createVariantInputSchema>;

export const updateVariantInputSchema = createVariantInputSchema.partial();
export type UpdateVariantInput = z.infer<typeof updateVariantInputSchema>;
```

- [ ] **Step 3: Accessory schema**

Create `packages/shared/src/schemas/accessory.ts`:

```ts
import { z } from 'zod';

export const createAccessoryInputSchema = z.object({
  sku: z.string().min(1).max(50).regex(/^[A-Z0-9-]+$/),
  name: z.string().min(1).max(100),
  category: z.string().max(50).nullable().optional(),
  basePrice: z.number().int().nonnegative(),
  description: z.string().max(500).nullable().optional(),
  sortOrder: z.number().int().nonnegative().default(0),
  active: z.boolean().default(true),
});
export type CreateAccessoryInput = z.infer<typeof createAccessoryInputSchema>;

export const updateAccessoryInputSchema = createAccessoryInputSchema.partial();
export type UpdateAccessoryInput = z.infer<typeof updateAccessoryInputSchema>;
```

- [ ] **Step 4: Inventory schemas**

Create `packages/shared/src/schemas/inventory.ts`:

```ts
import { z } from 'zod';
import { ITEM_TYPES, INVENTORY_REASONS } from '../enums.js';

export const itemTypeSchema = z.enum(ITEM_TYPES);
export const inventoryReasonSchema = z.enum(INVENTORY_REASONS);

export const adjustStockInputSchema = z.object({
  itemType: itemTypeSchema,
  itemId: z.string().min(1),
  branchId: z.string().min(1),
  delta: z.number().int().refine((n) => n !== 0, 'delta must be != 0'),
  reason: z.enum(['manual_in', 'manual_out', 'adjustment']),
  note: z.string().max(500).nullable().optional(),
});
export type AdjustStockInput = z.infer<typeof adjustStockInputSchema>;

export const createTransferInputSchema = z.object({
  fromBranchId: z.string().min(1),
  toBranchId: z.string().min(1),
  itemType: itemTypeSchema,
  itemId: z.string().min(1),
  quantity: z.number().int().positive(),
  note: z.string().max(500).nullable().optional(),
}).refine((v) => v.fromBranchId !== v.toBranchId, {
  message: 'fromBranchId must differ from toBranchId',
  path: ['toBranchId'],
});
export type CreateTransferInput = z.infer<typeof createTransferInputSchema>;
```

- [ ] **Step 5: Re-export from index**

Modify `packages/shared/src/schemas/index.ts` — append:

```ts
export * from './variant.js';
export * from './accessory.js';
export * from './inventory.js';
```

- [ ] **Step 6: Verify**

Run: `pnpm --filter @crm/shared typecheck`
Expected: PASS.

---

## Phase 3 — Catalog: variants

### Task T5: Variants — failing tests

**Files:**
- Create: `apps/api/src/modules/catalog/__tests__/variants.test.ts`
- Read for reference: `apps/api/src/__tests__/integration/users.test.ts`

- [ ] **Step 1: Write failing tests**

Create `apps/api/src/modules/catalog/__tests__/variants.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function getFirstVehicleModelId(app: any, env: any, userId: string): Promise<string> {
  const res = await authedFetch(app, env, userId, `${API}/vehicle-models`);
  const body = (await res.json()) as { models: { id: string }[] };
  return body.models[0].id;
}

describe('catalog variants', () => {
  it('super_admin creates a variant', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      body: JSON.stringify({ color: 'Đen', sku: 'KLARA-S-DEN', sortOrder: 0 }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { variant: { id: string; color: string } };
    expect(body.variant.color).toBe('Đen');
  });

  it('rejects duplicate (model, color)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    const opts = (sku: string) => ({ method: 'POST', body: JSON.stringify({ color: 'Đen', sku, sortOrder: 0 }) });
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, opts('KLARA-S-DEN'));
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, opts('KLARA-S-DEN-2'));
    expect(res.status).toBe(409);
  });

  it('rejects duplicate sku', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      body: JSON.stringify({ color: 'Đen', sku: 'DUP-SKU', sortOrder: 0 }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      body: JSON.stringify({ color: 'Trắng', sku: 'DUP-SKU', sortOrder: 0 }),
    });
    expect(res.status).toBe(409);
  });

  it('marketing cannot create variant', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.marketing.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      body: JSON.stringify({ color: 'Đen', sku: 'KLARA-S-DEN', sortOrder: 0 }),
    });
    expect(res.status).toBe(403);
  });

  it('list returns variants nested in model when ?include=variants', async () => {
    const { app, env, seeds } = await setupTestApp();
    const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
      method: 'POST',
      body: JSON.stringify({ color: 'Đen', sku: 'KLARA-S-DEN', sortOrder: 0 }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models?include=variants`);
    const body = (await res.json()) as { models: Array<{ id: string; variants?: { id: string }[] }> };
    const target = body.models.find((m) => m.id === modelId);
    expect(target?.variants?.length).toBeGreaterThanOrEqual(1);
  });
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `pnpm --filter @crm/api test -- --run variants`
Expected: FAIL — endpoints not implemented.

---

### Task T6: Variants — implement repo + service + routes

**Files:**
- Modify: `apps/api/src/modules/catalog/repo.ts`
- Modify: `apps/api/src/modules/catalog/service.ts`
- Modify: `apps/api/src/modules/catalog/routes.ts`

- [ ] **Step 1: Extend repo**

Append to `apps/api/src/modules/catalog/repo.ts` inside the returned object:

```ts
async listVariantsByModel(modelId: string) {
  return db.query.vehicleVariants.findMany({
    where: eq(vehicleVariants.modelId, modelId),
    orderBy: vehicleVariants.sortOrder,
  });
},
async listAllVariants() {
  return db.query.vehicleVariants.findMany({ orderBy: vehicleVariants.sortOrder });
},
async getVariantById(id: string) {
  return db.query.vehicleVariants.findFirst({ where: eq(vehicleVariants.id, id) });
},
async getVariantBySku(sku: string) {
  return db.query.vehicleVariants.findFirst({ where: eq(vehicleVariants.sku, sku) });
},
async getVariantByModelColor(modelId: string, color: string) {
  return db.query.vehicleVariants.findFirst({
    where: and(eq(vehicleVariants.modelId, modelId), eq(vehicleVariants.color, color)),
  });
},
async createVariant(row: VehicleVariantInsert): Promise<VehicleVariantRow> {
  await db.insert(vehicleVariants).values(row);
  const created = await db.query.vehicleVariants.findFirst({ where: eq(vehicleVariants.id, row.id) });
  if (!created) throw new Error('Insert failed');
  return created;
},
async updateVariant(id: string, patch: Partial<VehicleVariantInsert>): Promise<void> {
  await db.update(vehicleVariants).set(patch).where(eq(vehicleVariants.id, id));
},
async deleteVariant(id: string): Promise<void> {
  await db.delete(vehicleVariants).where(eq(vehicleVariants.id, id));
},
```

Update imports at top:

```ts
import { eq, and } from 'drizzle-orm';
import {
  vehicleModels, vehicleVariants,
  type VehicleModelRow, type VehicleModelInsert,
  type VehicleVariantRow, type VehicleVariantInsert,
} from '@crm/db';
```

- [ ] **Step 2: Extend service**

Append to `apps/api/src/modules/catalog/service.ts`:

```ts
import { newId } from '@crm/shared/utils/ulid';
import type { CreateVariantInput, UpdateVariantInput } from '@crm/shared';

export async function createVariantService(
  deps: CatalogServiceDeps,
  modelId: string,
  input: CreateVariantInput,
) {
  const model = await deps.repo.getVehicleModelById(modelId);
  if (!model) throw new NotFoundError('Vehicle model not found');

  const dupColor = await deps.repo.getVariantByModelColor(modelId, input.color);
  if (dupColor) throw new ConflictError(`Variant for color "${input.color}" already exists`);

  const dupSku = await deps.repo.getVariantBySku(input.sku);
  if (dupSku) throw new ConflictError(`Variant SKU "${input.sku}" already in use`);

  const now = Date.now();
  return deps.repo.createVariant({
    id: newId(),
    modelId,
    color: input.color,
    sku: input.sku,
    priceOverride: input.priceOverride ?? null,
    sortOrder: input.sortOrder ?? 0,
    active: input.active ?? true,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateVariantService(
  deps: CatalogServiceDeps,
  id: string,
  input: UpdateVariantInput,
) {
  const existing = await deps.repo.getVariantById(id);
  if (!existing) throw new NotFoundError('Variant not found');

  if (input.color && input.color !== existing.color) {
    const dup = await deps.repo.getVariantByModelColor(existing.modelId, input.color);
    if (dup) throw new ConflictError(`Variant for color "${input.color}" already exists`);
  }
  if (input.sku && input.sku !== existing.sku) {
    const dup = await deps.repo.getVariantBySku(input.sku);
    if (dup) throw new ConflictError(`Variant SKU "${input.sku}" already in use`);
  }

  await deps.repo.updateVariant(id, { ...input, updatedAt: Date.now() });
}

/** Delete: hard-delete if no inventory & no lead_purchases referenced; else soft-delete. */
export async function deleteVariantService(
  deps: CatalogServiceDeps,
  id: string,
): Promise<{ result: 'deleted' | 'deactivated' }> {
  const existing = await deps.repo.getVariantById(id);
  if (!existing) throw new NotFoundError('Variant not found');

  // For now we soft-delete unconditionally (full inventory check happens once inventory module lands).
  // Inventory check is added in T7 once getInventoryForItem is available — leaving TODO marker here
  // is acceptable but plan intent is: gate the hard-delete on inventory zero AND no purchase usage.
  await deps.repo.updateVariant(id, { active: false, updatedAt: Date.now() });
  return { result: 'deactivated' };
}

export async function listVehicleModelsWithVariantsService(deps: CatalogServiceDeps) {
  const models = await deps.repo.listVehicleModels();
  const allVariants = await deps.repo.listAllVariants();
  const byModel = new Map<string, typeof allVariants>();
  for (const v of allVariants) {
    const arr = byModel.get(v.modelId) ?? [];
    arr.push(v);
    byModel.set(v.modelId, arr);
  }
  return models.map((m) => ({ ...m, variants: byModel.get(m.id) ?? [] }));
}
```

- [ ] **Step 3: Extend routes**

Modify `apps/api/src/modules/catalog/routes.ts`. Update existing list route to support `?include=variants`:

```ts
catalogRoutes.get('/vehicle-models', async (c) => {
  const include = c.req.query('include');
  const repo = createCatalogRepo(createDb(c.env.DB));
  if (include === 'variants') {
    const rows = await listVehicleModelsWithVariantsService({ repo });
    return c.json({ models: rows });
  }
  const rows = await listVehicleModelsService({ repo });
  return c.json({ models: rows });
});
```

Add new endpoints (after `toggle-active`):

```ts
catalogRoutes.get('/vehicle-models/:id/variants', async (c) => {
  const repo = createCatalogRepo(createDb(c.env.DB));
  const rows = await repo.listVariantsByModel(c.req.param('id'));
  return c.json({ variants: rows });
});

catalogRoutes.post('/vehicle-models/:id/variants', requireRole('super_admin', 'admin'), async (c) => {
  const input = createVariantInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  const row = await createVariantService({ repo }, c.req.param('id'), input);
  return c.json({ variant: row }, 201);
});

catalogRoutes.patch('/variants/:id', requireRole('super_admin', 'admin'), async (c) => {
  const input = updateVariantInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  await updateVariantService({ repo }, c.req.param('id'), input);
  return c.json({ ok: true });
});

catalogRoutes.delete('/variants/:id', requireRole('super_admin', 'admin'), async (c) => {
  const repo = createCatalogRepo(createDb(c.env.DB));
  const result = await deleteVariantService({ repo }, c.req.param('id'));
  return c.json(result);
});
```

Update imports at top of `routes.ts`:

```ts
import {
  createVehicleModelInputSchema, updateVehicleModelInputSchema,
  createVariantInputSchema, updateVariantInputSchema,
} from '@crm/shared';
import {
  listVehicleModelsService, createVehicleModelService,
  updateVehicleModelService, toggleVehicleModelActiveService,
  listVehicleModelsWithVariantsService,
  createVariantService, updateVariantService, deleteVariantService,
} from './service.js';
```

- [ ] **Step 4: Run variant tests — verify pass**

Run: `pnpm --filter @crm/api test -- --run variants`
Expected: PASS (5 tests).

- [ ] **Step 5: Run full API test suite**

Run: `pnpm --filter @crm/api test`
Expected: All existing tests still pass.

---

### Task T7: Variants — wire delete-with-inventory-check (DEFERRED-STUB)

> **This task is intentionally a stub.** The actual hard-vs-soft delete logic for variants and accessories is implemented in **T15 step 6** once the inventory module is in place. T7 is left in the task list only for traceability — when executing, simply mark it complete and move on.

- [ ] **Step 1: Add a TODO marker only.** In `deleteVariantService` (currently always soft-deletes from T6), add the comment `// TODO(T15.6): hard-delete when inventory total === 0`. Do not implement here.

---

## Phase 4 — Catalog: accessories

### Task T8: Accessories — failing tests

**Files:**
- Create: `apps/api/src/modules/catalog/__tests__/accessories.test.ts`

- [ ] **Step 1: Write failing tests**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

describe('catalog accessories', () => {
  it('super_admin creates accessory', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, {
      method: 'POST',
      body: JSON.stringify({ sku: 'HELMET-RED', name: 'Mũ bảo hiểm đỏ', basePrice: 350000, sortOrder: 0 }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { accessory: { id: string; sku: string } };
    expect(body.accessory.sku).toBe('HELMET-RED');
  });

  it('rejects duplicate sku', async () => {
    const { app, env, seeds } = await setupTestApp();
    const opts = { method: 'POST', body: JSON.stringify({ sku: 'HELMET-X', name: 'Mũ', basePrice: 100000, sortOrder: 0 }) };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, opts);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, opts);
    expect(res.status).toBe(409);
  });

  it('marketing cannot create', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, `${API}/accessories`, {
      method: 'POST',
      body: JSON.stringify({ sku: 'X-1', name: 'X', basePrice: 100, sortOrder: 0 }),
    });
    expect(res.status).toBe(403);
  });

  it('list filters by active and search query', async () => {
    const { app, env, seeds } = await setupTestApp();
    const a1 = { method: 'POST', body: JSON.stringify({ sku: 'HELMET-A', name: 'Mũ A', basePrice: 100, sortOrder: 0 }) };
    const a2 = { method: 'POST', body: JSON.stringify({ sku: 'RAIN-A', name: 'Áo mưa A', basePrice: 50, sortOrder: 0 }) };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, a1);
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories`, a2);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/accessories?q=mưa`);
    const body = (await res.json()) as { accessories: { sku: string }[] };
    expect(body.accessories.map((x) => x.sku)).toEqual(['RAIN-A']);
  });
});
```

- [ ] **Step 2: Run — verify fail**

Run: `pnpm --filter @crm/api test -- --run accessories`
Expected: FAIL.

---

### Task T9: Accessories — implement repo + service + routes

**Files:**
- Modify: `apps/api/src/modules/catalog/repo.ts`
- Modify: `apps/api/src/modules/catalog/service.ts`
- Modify: `apps/api/src/modules/catalog/routes.ts`

- [ ] **Step 1: Extend repo**

Append to repo:

```ts
async listAccessories(opts: { active?: boolean; q?: string } = {}) {
  // Hand-build WHERE clauses
  const where = [];
  if (opts.active !== undefined) where.push(eq(accessories.active, opts.active));
  if (opts.q && opts.q.trim()) {
    const term = `%${opts.q.trim()}%`;
    where.push(or(like(accessories.name, term), like(accessories.sku, term)));
  }
  return db.query.accessories.findMany({
    where: where.length ? and(...where) : undefined,
    orderBy: accessories.sortOrder,
  });
},
async getAccessoryById(id: string) {
  return db.query.accessories.findFirst({ where: eq(accessories.id, id) });
},
async getAccessoryBySku(sku: string) {
  return db.query.accessories.findFirst({ where: eq(accessories.sku, sku) });
},
async createAccessory(row: AccessoryInsert): Promise<AccessoryRow> {
  await db.insert(accessories).values(row);
  const created = await db.query.accessories.findFirst({ where: eq(accessories.id, row.id) });
  if (!created) throw new Error('Insert failed');
  return created;
},
async updateAccessory(id: string, patch: Partial<AccessoryInsert>): Promise<void> {
  await db.update(accessories).set(patch).where(eq(accessories.id, id));
},
async deleteAccessory(id: string): Promise<void> {
  await db.delete(accessories).where(eq(accessories.id, id));
},
```

Update imports in `repo.ts`:

```ts
import { eq, and, or, like } from 'drizzle-orm';
import {
  vehicleModels, vehicleVariants, accessories,
  type VehicleModelRow, type VehicleModelInsert,
  type VehicleVariantRow, type VehicleVariantInsert,
  type AccessoryRow, type AccessoryInsert,
} from '@crm/db';
```

- [ ] **Step 2: Extend service**

```ts
import type { CreateAccessoryInput, UpdateAccessoryInput } from '@crm/shared';

export async function listAccessoriesService(
  deps: CatalogServiceDeps,
  opts: { active?: boolean; q?: string } = {},
) {
  return deps.repo.listAccessories(opts);
}

export async function createAccessoryService(deps: CatalogServiceDeps, input: CreateAccessoryInput) {
  const dup = await deps.repo.getAccessoryBySku(input.sku);
  if (dup) throw new ConflictError(`Accessory SKU "${input.sku}" already in use`);
  const now = Date.now();
  return deps.repo.createAccessory({
    id: newId(),
    sku: input.sku,
    name: input.name,
    category: input.category ?? null,
    basePrice: input.basePrice,
    description: input.description ?? null,
    sortOrder: input.sortOrder ?? 0,
    active: input.active ?? true,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateAccessoryService(
  deps: CatalogServiceDeps,
  id: string,
  input: UpdateAccessoryInput,
) {
  const existing = await deps.repo.getAccessoryById(id);
  if (!existing) throw new NotFoundError('Accessory not found');
  if (input.sku && input.sku !== existing.sku) {
    const dup = await deps.repo.getAccessoryBySku(input.sku);
    if (dup) throw new ConflictError(`Accessory SKU "${input.sku}" already in use`);
  }
  await deps.repo.updateAccessory(id, { ...input, updatedAt: Date.now() });
}

export async function deleteAccessoryService(
  deps: CatalogServiceDeps,
  id: string,
): Promise<{ result: 'deleted' | 'deactivated' }> {
  const existing = await deps.repo.getAccessoryById(id);
  if (!existing) throw new NotFoundError('Accessory not found');
  // TODO(T11): hard-delete when inventory total === 0
  await deps.repo.updateAccessory(id, { active: false, updatedAt: Date.now() });
  return { result: 'deactivated' };
}
```

- [ ] **Step 3: Extend routes**

Add to `routes.ts`:

```ts
catalogRoutes.get('/accessories', async (c) => {
  const active = c.req.query('active');
  const q = c.req.query('q') ?? undefined;
  const repo = createCatalogRepo(createDb(c.env.DB));
  const rows = await listAccessoriesService(
    { repo },
    { active: active === undefined ? undefined : active === 'true', q },
  );
  return c.json({ accessories: rows });
});

catalogRoutes.post('/accessories', requireRole('super_admin', 'admin'), async (c) => {
  const input = createAccessoryInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  const row = await createAccessoryService({ repo }, input);
  return c.json({ accessory: row }, 201);
});

catalogRoutes.patch('/accessories/:id', requireRole('super_admin', 'admin'), async (c) => {
  const input = updateAccessoryInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  await updateAccessoryService({ repo }, c.req.param('id'), input);
  return c.json({ ok: true });
});

catalogRoutes.delete('/accessories/:id', requireRole('super_admin', 'admin'), async (c) => {
  const repo = createCatalogRepo(createDb(c.env.DB));
  const result = await deleteAccessoryService({ repo }, c.req.param('id'));
  return c.json(result);
});
```

Update imports for new schemas + service exports.

- [ ] **Step 4: Run accessory tests — verify pass**

Run: `pnpm --filter @crm/api test -- --run accessories`
Expected: PASS (4 tests).

---

## Phase 5 — Inventory module

### Task T10: Scaffold inventory module

**Files:**
- Create: `apps/api/src/modules/inventory/types.ts`
- Create: `apps/api/src/modules/inventory/access.ts`
- Create: `apps/api/src/modules/inventory/repo.ts` (skeleton)
- Create: `apps/api/src/modules/inventory/service.ts` (skeleton)
- Create: `apps/api/src/modules/inventory/routes.ts`
- Modify: `apps/api/src/app.ts` (mount route)

- [ ] **Step 1: types.ts**

```ts
import type { ItemType, InventoryReason } from '@crm/shared';
export type { ItemType, InventoryReason };

export interface ItemRef {
  itemType: ItemType;
  itemId: string;
}
```

- [ ] **Step 2: access.ts**

```ts
import { ForbiddenError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';

/** Returns the branchId an actor is restricted to read, or null = all branches. */
export function readScope(actor: AuthedUser): string | null {
  if (actor.role === 'super_admin') return null;
  // admin, marketing, sale: only their branch
  return actor.branchId ?? null;
}

/** Throws if actor cannot perform write actions (adjust/transfer) on a given branch. */
export function assertCanWriteBranch(actor: AuthedUser, branchId: string): void {
  if (actor.role === 'super_admin') return;
  if (actor.role === 'admin' && actor.branchId === branchId) return;
  throw new ForbiddenError('Cannot modify inventory in this branch');
}

export function canWrite(actor: AuthedUser): boolean {
  return actor.role === 'super_admin' || actor.role === 'admin';
}
```

- [ ] **Step 3: repo.ts skeleton**

```ts
import { and, eq, sql, desc } from 'drizzle-orm';
import {
  inventory, inventoryMovements, inventoryTransfers,
  vehicleVariants, accessories,
  type InventoryRow, type InventoryMovementInsert, type InventoryTransferInsert,
} from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import type { ItemType } from '@crm/shared';

export function createInventoryRepo(db: AppDb) {
  return {
    async getRow(itemType: ItemType, itemId: string, branchId: string): Promise<InventoryRow | undefined> {
      return db.query.inventory.findFirst({
        where: and(
          eq(inventory.itemType, itemType),
          eq(inventory.itemId, itemId),
          eq(inventory.branchId, branchId),
        ),
      });
    },

    /** Atomic conditional UPDATE that prevents quantity going negative. */
    async tryDecrement(
      itemType: ItemType, itemId: string, branchId: string, qty: number, now: number,
    ): Promise<boolean> {
      const result = await db.run(sql`
        UPDATE inventory SET quantity = quantity - ${qty}, updated_at = ${now}
        WHERE item_type = ${itemType} AND item_id = ${itemId} AND branch_id = ${branchId}
          AND quantity >= ${qty}
      `);
      return (result as any).meta?.changes === 1 || (result as any).changes === 1;
    },

    /** Upsert that increments quantity, creating row if missing. */
    async upsertIncrement(
      itemType: ItemType, itemId: string, branchId: string, qty: number, now: number,
    ): Promise<void> {
      await db.run(sql`
        INSERT INTO inventory (item_type, item_id, branch_id, quantity, updated_at)
        VALUES (${itemType}, ${itemId}, ${branchId}, ${qty}, ${now})
        ON CONFLICT(item_type, item_id, branch_id)
        DO UPDATE SET quantity = quantity + ${qty}, updated_at = ${now}
      `);
    },

    async insertMovement(row: InventoryMovementInsert): Promise<void> {
      await db.insert(inventoryMovements).values(row);
    },

    async insertTransfer(row: InventoryTransferInsert): Promise<void> {
      await db.insert(inventoryTransfers).values(row);
    },

    async itemExists(itemType: ItemType, itemId: string): Promise<boolean> {
      if (itemType === 'vehicle_variant') {
        const r = await db.query.vehicleVariants.findFirst({ where: eq(vehicleVariants.id, itemId) });
        return !!r;
      }
      const r = await db.query.accessories.findFirst({ where: eq(accessories.id, itemId) });
      return !!r;
    },
  };
}
```

- [ ] **Step 4: service.ts skeleton**

```ts
import type { createInventoryRepo } from './repo.js';
import type { AuthedUser } from '../../env.js';

export interface InventoryServiceDeps {
  repo: ReturnType<typeof createInventoryRepo>;
  actor: AuthedUser;
}
```

- [ ] **Step 5: routes.ts skeleton + mount**

```ts
import { Hono } from 'hono';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';

export const inventoryRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();
inventoryRoutes.use('*', requireAuth);

// Endpoints will be added in T11–T15.
```

Modify `apps/api/src/app.ts` — add import + mount before `catalog`:

```ts
import { inventoryRoutes } from './modules/inventory/routes.js';
// ...
app.route('/api/v1/inventory', inventoryRoutes);
app.route('/api/v1', catalogRoutes); // catalog stays at root v1 since it has /vehicle-models, /accessories, /lead-sources, /settings
```

- [ ] **Step 6: Verify typecheck + existing tests**

Run: `pnpm typecheck && pnpm --filter @crm/api test`
Expected: PASS (no new tests yet).

---

### Task T11: Inventory — read APIs (list + detail)

**Files:**
- Create: `apps/api/src/modules/inventory/__tests__/list.test.ts`
- Modify: `apps/api/src/modules/inventory/repo.ts`, `service.ts`, `routes.ts`

- [ ] **Step 1: Write failing tests**

`__tests__/list.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function seedInventory(app: any, env: any, superAdminId: string) {
  // Create a model + variant + accessory + adjust 5 stock in cs1 + 0 in cs2
  const modelsRes = await authedFetch(app, env, superAdminId, `${API}/vehicle-models`);
  const { models } = (await modelsRes.json()) as { models: { id: string }[] };
  const modelId = models[0].id;
  const vRes = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST',
    body: JSON.stringify({ color: 'Đen', sku: 'TEST-DEN', sortOrder: 0 }),
  });
  const { variant } = (await vRes.json()) as { variant: { id: string } };
  const aRes = await authedFetch(app, env, superAdminId, `${API}/accessories`, {
    method: 'POST',
    body: JSON.stringify({ sku: 'HELMET-T', name: 'Mũ', basePrice: 100, sortOrder: 0 }),
  });
  const { accessory } = (await aRes.json()) as { accessory: { id: string } };

  // Adjust +5 in cs1
  await authedFetch(app, env, superAdminId, `${API}/inventory/adjust`, {
    method: 'POST',
    body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', delta: 5, reason: 'manual_in' }),
  });
  return { variantId: variant.id, accessoryId: accessory.id };
}

describe('inventory list', () => {
  it('super_admin sees all branches', async () => {
    const { app, env, seeds } = await setupTestApp();
    await seedInventory(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { items: Array<{ branchId: string; quantity: number }> };
    expect(body.items.find((x) => x.branchId === 'cs1' && x.quantity === 5)).toBeTruthy();
  });

  it('admin sees only own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    await seedInventory(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.adminCs2.id, `${API}/inventory`);
    const body = (await res.json()) as { items: Array<{ branchId: string }> };
    expect(body.items.every((x) => x.branchId === 'cs2')).toBe(true);
  });

  it('lowStockThreshold filter', async () => {
    const { app, env, seeds } = await setupTestApp();
    const { accessoryId } = await seedInventory(app, env, seeds.superAdmin.id);
    // Add a second branch row at quantity 1 so we can assert the filter excludes the qty=5 row
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST',
      body: JSON.stringify({ itemType: 'accessory', itemId: accessoryId, branchId: 'cs1', delta: 1, reason: 'manual_in' }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?lowStockThreshold=2`);
    const body = (await res.json()) as { items: Array<{ quantity: number }> };
    expect(body.items.length).toBeGreaterThanOrEqual(1);
    expect(body.items.every((x) => x.quantity <= 2)).toBe(true);
  });

  it('itemType filter', async () => {
    const { app, env, seeds } = await setupTestApp();
    await seedInventory(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?itemType=vehicle_variant`);
    const body = (await res.json()) as { items: Array<{ itemType: string }> };
    expect(body.items.every((x) => x.itemType === 'vehicle_variant')).toBe(true);
  });
});
```

- [ ] **Step 2: Run — verify fail**

Run: `pnpm --filter @crm/api test -- --run inventory/list`
Expected: FAIL — endpoint missing.

- [ ] **Step 3: Implement repo list**

Append to `repo.ts`:

```ts
async listJoined(opts: {
  branchId?: string;
  itemType?: ItemType;
  q?: string;
  lowStockThreshold?: number;
}) {
  // Build queries for each itemType separately, then UNION ALL via raw SQL, with a name+sku join.
  // For simplicity at this scale (small dataset), do two queries and merge in JS.
  const where: any[] = [];
  if (opts.branchId) where.push(eq(inventory.branchId, opts.branchId));
  if (opts.itemType) where.push(eq(inventory.itemType, opts.itemType));
  if (opts.lowStockThreshold !== undefined) where.push(sql`quantity <= ${opts.lowStockThreshold}`);

  const rows = await db.query.inventory.findMany({ where: where.length ? and(...where) : undefined });

  // enrich with sku/name
  const variantIds = rows.filter((r) => r.itemType === 'vehicle_variant').map((r) => r.itemId);
  const accIds = rows.filter((r) => r.itemType === 'accessory').map((r) => r.itemId);

  const variants = variantIds.length
    ? await db.query.vehicleVariants.findMany({ where: (vv, { inArray }) => inArray(vv.id, variantIds) })
    : [];
  const accs = accIds.length
    ? await db.query.accessories.findMany({ where: (a, { inArray }) => inArray(a.id, accIds) })
    : [];

  const variantById = new Map(variants.map((v) => [v.id, v]));
  const accById = new Map(accs.map((a) => [a.id, a]));

  let enriched = rows.map((r) => {
    if (r.itemType === 'vehicle_variant') {
      const v = variantById.get(r.itemId);
      return { ...r, sku: v?.sku ?? null, name: v ? `${v.color}` : null, modelId: v?.modelId ?? null };
    }
    const a = accById.get(r.itemId);
    return { ...r, sku: a?.sku ?? null, name: a?.name ?? null, modelId: null };
  });

  if (opts.q && opts.q.trim()) {
    const term = opts.q.trim().toLowerCase();
    enriched = enriched.filter(
      (r) => (r.sku?.toLowerCase().includes(term) || r.name?.toLowerCase().includes(term)),
    );
  }
  return enriched;
},
```

- [ ] **Step 4: Implement service + route**

Append to `service.ts`:

```ts
import { readScope } from './access.js';

export async function listInventoryService(deps: InventoryServiceDeps, opts: {
  branchId?: string; itemType?: 'vehicle_variant' | 'accessory'; q?: string; lowStockThreshold?: number;
}) {
  const scope = readScope(deps.actor);
  const effectiveBranch = scope ?? opts.branchId;
  return deps.repo.listJoined({ ...opts, branchId: effectiveBranch });
}
```

Add to `routes.ts`:

```ts
import { createDb } from '../../lib/db.js';
import { createInventoryRepo } from './repo.js';
import { listInventoryService } from './service.js';
import { z } from 'zod';

const listQuerySchema = z.object({
  branchId: z.string().optional(),
  itemType: z.enum(['vehicle_variant', 'accessory']).optional(),
  q: z.string().optional(),
  lowStockThreshold: z.coerce.number().int().nonnegative().optional(),
});

inventoryRoutes.get('/', async (c) => {
  const opts = listQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user');
  const items = await listInventoryService({ repo, actor }, opts);
  return c.json({ items });
});
```

- [ ] **Step 5: Run tests — verify pass**

Run: `pnpm --filter @crm/api test -- --run inventory/list`
Expected: PASS (the `lowStockThreshold` test may need the seed to leave at least one row at 0 — verify with the actual seed; if not, add a second adjust to create that condition).

---

### Task T12: Inventory — adjust endpoint

**Files:**
- Create: `apps/api/src/modules/inventory/__tests__/adjust.test.ts`
- Modify: `apps/api/src/modules/inventory/{repo,service,routes}.ts`

- [ ] **Step 1: Failing tests**

`adjust.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function makeVariant(app: any, env: any, superAdminId: string) {
  const m = await authedFetch(app, env, superAdminId, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string }[] };
  const v = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${models[0].id}/variants`, {
    method: 'POST',
    body: JSON.stringify({ color: 'Đen', sku: 'ADJ-DEN', sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };
  return variant.id;
}

describe('inventory adjust', () => {
  it('admin in own branch increments stock', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariant(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variantId, branchId: 'cs1', delta: 3, reason: 'manual_in' }),
    });
    expect(res.status).toBe(200);
    const list = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const body = (await list.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(body.items.find((x) => x.itemId === variantId)?.quantity).toBe(3);
  });

  it('admin cs1 cannot adjust cs2 stock', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariant(app, env, seeds.superAdmin.id);
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variantId, branchId: 'cs2', delta: 3, reason: 'manual_in' }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects negative result', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariant(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variantId, branchId: 'cs1', delta: 2, reason: 'manual_in' }),
    });
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variantId, branchId: 'cs1', delta: -5, reason: 'manual_out' }),
    });
    expect(res.status).toBe(400);
  });

  it('records movement audit log', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariant(app, env, seeds.superAdmin.id);
    await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/adjust`, {
      method: 'POST',
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variantId, branchId: 'cs1', delta: 4, reason: 'manual_in', note: 'nhập đầu kỳ' }),
    });
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/movements`);
    const body = (await m.json()) as { movements: Array<{ delta: number; reason: string; note: string | null }> };
    const last = body.movements[0];
    expect(last.delta).toBe(4);
    expect(last.reason).toBe('manual_in');
    expect(last.note).toBe('nhập đầu kỳ');
  });
});
```

- [ ] **Step 2: Run — verify fail**

Run: `pnpm --filter @crm/api test -- --run adjust`
Expected: FAIL.

- [ ] **Step 3: Implement adjust service**

Append to `service.ts`:

```ts
import { newId } from '@crm/shared/utils/ulid';
import type { AdjustStockInput } from '@crm/shared';
import { BadRequestError, NotFoundError } from '../../lib/errors.js';
import { assertCanWriteBranch } from './access.js';

export async function adjustStockService(deps: InventoryServiceDeps, input: AdjustStockInput) {
  assertCanWriteBranch(deps.actor, input.branchId);

  const exists = await deps.repo.itemExists(input.itemType, input.itemId);
  if (!exists) throw new NotFoundError('Item not found');

  const now = Date.now();

  if (input.delta > 0) {
    await deps.repo.upsertIncrement(input.itemType, input.itemId, input.branchId, input.delta, now);
  } else {
    const ok = await deps.repo.tryDecrement(input.itemType, input.itemId, input.branchId, -input.delta, now);
    if (!ok) {
      const cur = await deps.repo.getRow(input.itemType, input.itemId, input.branchId);
      throw new BadRequestError('Insufficient stock', { available: cur?.quantity ?? 0 });
    }
  }

  await deps.repo.insertMovement({
    id: newId(),
    itemType: input.itemType,
    itemId: input.itemId,
    branchId: input.branchId,
    delta: input.delta,
    reason: input.reason,
    refType: null,
    refId: null,
    userId: deps.actor.id,
    note: input.note ?? null,
    createdAt: now,
  });

  return { ok: true };
}
```

- [ ] **Step 4: Add route**

```ts
import { adjustStockInputSchema } from '@crm/shared';
import { adjustStockService } from './service.js';

inventoryRoutes.post('/adjust', async (c) => {
  const input = adjustStockInputSchema.parse(await c.req.json());
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user');
  const result = await adjustStockService({ repo, actor }, input);
  return c.json(result);
});
```

- [ ] **Step 5: Run — verify pass**

Run: `pnpm --filter @crm/api test -- --run adjust`
Expected: PASS (4 tests). The "movement audit log" test needs `/movements` endpoint — implement next, OR move that assertion into a follow-up test in T14.

> If movements endpoint doesn't exist yet: comment out the audit-log test block; add it back during T14. Run remaining 3 tests now and confirm pass. Then implement T13/T14 and re-enable.

---

### Task T13: Inventory — transfer endpoint

**Files:**
- Create: `apps/api/src/modules/inventory/__tests__/transfer.test.ts`
- Modify: `apps/api/src/modules/inventory/{repo,service,routes}.ts`

- [ ] **Step 1: Failing tests**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

async function makeVariantWithStock(app: any, env: any, superAdminId: string, branchId: string, qty: number) {
  const m = await authedFetch(app, env, superAdminId, `${API}/vehicle-models`);
  const { models } = (await m.json()) as { models: { id: string }[] };
  const v = await authedFetch(app, env, superAdminId, `${API}/vehicle-models/${models[0].id}/variants`, {
    method: 'POST', body: JSON.stringify({ color: 'Đỏ', sku: 'XFER-DO', sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };
  await authedFetch(app, env, superAdminId, `${API}/inventory/adjust`, {
    method: 'POST',
    body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId, delta: qty, reason: 'manual_in' }),
  });
  return variant.id;
}

describe('inventory transfer', () => {
  it('happy path moves stock A → B + creates 2 movements', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantWithStock(app, env, seeds.superAdmin.id, 'cs1', 5);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`, {
      method: 'POST',
      body: JSON.stringify({ fromBranchId: 'cs1', toBranchId: 'cs2', itemType: 'vehicle_variant', itemId: variantId, quantity: 2 }),
    });
    expect(res.status).toBe(201);

    const cs1 = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const cs2 = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs2`);
    const cs1Body = (await cs1.json()) as { items: Array<{ itemId: string; quantity: number }> };
    const cs2Body = (await cs2.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(cs1Body.items.find((x) => x.itemId === variantId)?.quantity).toBe(3);
    expect(cs2Body.items.find((x) => x.itemId === variantId)?.quantity).toBe(2);
  });

  it('rejects insufficient stock and does not modify state', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantWithStock(app, env, seeds.superAdmin.id, 'cs1', 1);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`, {
      method: 'POST',
      body: JSON.stringify({ fromBranchId: 'cs1', toBranchId: 'cs2', itemType: 'vehicle_variant', itemId: variantId, quantity: 5 }),
    });
    expect(res.status).toBe(400);
    const cs1 = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const cs1Body = (await cs1.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(cs1Body.items.find((x) => x.itemId === variantId)?.quantity).toBe(1);
  });

  it('admin cs1 cannot transfer FROM cs2', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantWithStock(app, env, seeds.superAdmin.id, 'cs2', 5);
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/transfers`, {
      method: 'POST',
      body: JSON.stringify({ fromBranchId: 'cs2', toBranchId: 'cs1', itemType: 'vehicle_variant', itemId: variantId, quantity: 1 }),
    });
    expect(res.status).toBe(403);
  });

  it('rejects from === to', async () => {
    const { app, env, seeds } = await setupTestApp();
    const variantId = await makeVariantWithStock(app, env, seeds.superAdmin.id, 'cs1', 5);
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`, {
      method: 'POST',
      body: JSON.stringify({ fromBranchId: 'cs1', toBranchId: 'cs1', itemType: 'vehicle_variant', itemId: variantId, quantity: 1 }),
    });
    expect(res.status).toBe(400);
  });
});
```

- [ ] **Step 2: Run — verify fail**

Run: `pnpm --filter @crm/api test -- --run transfer`
Expected: FAIL.

- [ ] **Step 3: Implement transfer service**

Append to `service.ts`:

```ts
import type { CreateTransferInput } from '@crm/shared';

export async function transferStockService(deps: InventoryServiceDeps, input: CreateTransferInput) {
  assertCanWriteBranch(deps.actor, input.fromBranchId);

  const exists = await deps.repo.itemExists(input.itemType, input.itemId);
  if (!exists) throw new NotFoundError('Item not found');

  const now = Date.now();
  // Atomic-ish: conditional decrement on source first, then increment + record. D1 has no nested tx,
  // but the conditional UPDATE prevents over-shipping. Increment + records ride after success.
  const ok = await deps.repo.tryDecrement(input.itemType, input.itemId, input.fromBranchId, input.quantity, now);
  if (!ok) {
    const cur = await deps.repo.getRow(input.itemType, input.itemId, input.fromBranchId);
    throw new BadRequestError('Insufficient stock', { available: cur?.quantity ?? 0 });
  }

  await deps.repo.upsertIncrement(input.itemType, input.itemId, input.toBranchId, input.quantity, now);

  const transferId = newId();
  await deps.repo.insertTransfer({
    id: transferId,
    fromBranchId: input.fromBranchId,
    toBranchId: input.toBranchId,
    itemType: input.itemType,
    itemId: input.itemId,
    quantity: input.quantity,
    note: input.note ?? null,
    createdBy: deps.actor.id,
    createdAt: now,
  });
  await deps.repo.insertMovement({
    id: newId(), itemType: input.itemType, itemId: input.itemId, branchId: input.fromBranchId,
    delta: -input.quantity, reason: 'transfer_out', refType: 'transfer', refId: transferId,
    userId: deps.actor.id, note: input.note ?? null, createdAt: now,
  });
  await deps.repo.insertMovement({
    id: newId(), itemType: input.itemType, itemId: input.itemId, branchId: input.toBranchId,
    delta: input.quantity, reason: 'transfer_in', refType: 'transfer', refId: transferId,
    userId: deps.actor.id, note: input.note ?? null, createdAt: now,
  });

  return { id: transferId };
}
```

- [ ] **Step 4: Add route**

```ts
import { createTransferInputSchema } from '@crm/shared';
import { transferStockService } from './service.js';

inventoryRoutes.post('/transfers', async (c) => {
  const input = createTransferInputSchema.parse(await c.req.json());
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user');
  const result = await transferStockService({ repo, actor }, input);
  return c.json({ transfer: result }, 201);
});
```

- [ ] **Step 5: Run — verify pass**

Run: `pnpm --filter @crm/api test -- --run transfer`
Expected: PASS (4 tests).

---

### Task T14: Inventory — movements + transfers list endpoints

**Files:**
- Create: `apps/api/src/modules/inventory/__tests__/movements.test.ts`
- Modify: `repo.ts`, `service.ts`, `routes.ts`

- [ ] **Step 1: Failing tests**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

describe('inventory movements + transfers', () => {
  it('lists movements with filters', async () => {
    const { app, env, seeds } = await setupTestApp();
    // seed via existing endpoints
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
    const { models } = (await m.json()) as { models: { id: string }[] };
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${models[0].id}/variants`, {
      method: 'POST', body: JSON.stringify({ color: 'Đen', sku: 'M-T', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST',
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', delta: 4, reason: 'manual_in' }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/movements?reason=manual_in`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { movements: Array<{ reason: string }> };
    expect(body.movements.every((x) => x.reason === 'manual_in')).toBe(true);
  });

  it('admin only sees movements in own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
    const { models } = (await m.json()) as { models: { id: string }[] };
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${models[0].id}/variants`, {
      method: 'POST', body: JSON.stringify({ color: 'Đỏ', sku: 'M-D', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST',
      body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs2', delta: 1, reason: 'manual_in' }),
    });
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/inventory/movements`);
    const body = (await res.json()) as { movements: Array<{ branchId: string }> };
    expect(body.movements.every((x) => x.branchId === 'cs1')).toBe(true);
  });

  it('lists transfers', async () => {
    const { app, env, seeds } = await setupTestApp();
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
    const { models } = (await m.json()) as { models: { id: string }[] };
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${models[0].id}/variants`, {
      method: 'POST', body: JSON.stringify({ color: 'Vàng', sku: 'M-V', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST', body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', delta: 5, reason: 'manual_in' }),
    });
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`, {
      method: 'POST', body: JSON.stringify({ fromBranchId: 'cs1', toBranchId: 'cs2', itemType: 'vehicle_variant', itemId: variant.id, quantity: 1 }),
    });
    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/transfers`);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { transfers: Array<unknown> };
    expect(body.transfers.length).toBeGreaterThanOrEqual(1);
  });
});
```

- [ ] **Step 2: Run — verify fail**

Run: `pnpm --filter @crm/api test -- --run movements`
Expected: FAIL.

- [ ] **Step 3: Implement repo + service**

Append to `repo.ts`:

```ts
async listMovements(opts: {
  branchId?: string; itemType?: ItemType; itemId?: string; reason?: string;
  dateFrom?: number; dateTo?: number;
}) {
  const where: any[] = [];
  if (opts.branchId) where.push(eq(inventoryMovements.branchId, opts.branchId));
  if (opts.itemType) where.push(eq(inventoryMovements.itemType, opts.itemType));
  if (opts.itemId) where.push(eq(inventoryMovements.itemId, opts.itemId));
  if (opts.reason) where.push(eq(inventoryMovements.reason, opts.reason));
  if (opts.dateFrom !== undefined) where.push(sql`created_at >= ${opts.dateFrom}`);
  if (opts.dateTo !== undefined) where.push(sql`created_at <= ${opts.dateTo}`);
  return db.query.inventoryMovements.findMany({
    where: where.length ? and(...where) : undefined,
    orderBy: [desc(inventoryMovements.createdAt)],
    limit: 500,
  });
},

async listTransfers(opts: { branchId?: string; dateFrom?: number; dateTo?: number }) {
  const where: any[] = [];
  if (opts.branchId) {
    where.push(sql`(from_branch_id = ${opts.branchId} OR to_branch_id = ${opts.branchId})`);
  }
  if (opts.dateFrom !== undefined) where.push(sql`created_at >= ${opts.dateFrom}`);
  if (opts.dateTo !== undefined) where.push(sql`created_at <= ${opts.dateTo}`);
  return db.query.inventoryTransfers.findMany({
    where: where.length ? and(...where) : undefined,
    orderBy: [desc(inventoryTransfers.createdAt)],
    limit: 500,
  });
},
```

Append to `service.ts`:

```ts
export async function listMovementsService(deps: InventoryServiceDeps, opts: {
  itemType?: 'vehicle_variant' | 'accessory'; itemId?: string; branchId?: string;
  reason?: string; dateFrom?: number; dateTo?: number;
}) {
  const scope = readScope(deps.actor);
  return deps.repo.listMovements({ ...opts, branchId: scope ?? opts.branchId });
}

export async function listTransfersService(deps: InventoryServiceDeps, opts: {
  branchId?: string; dateFrom?: number; dateTo?: number;
}) {
  const scope = readScope(deps.actor);
  return deps.repo.listTransfers({ ...opts, branchId: scope ?? opts.branchId });
}
```

- [ ] **Step 4: Add routes**

```ts
const movementsQuerySchema = z.object({
  itemType: z.enum(['vehicle_variant', 'accessory']).optional(),
  itemId: z.string().optional(),
  branchId: z.string().optional(),
  reason: z.string().optional(),
  dateFrom: z.coerce.number().int().optional(),
  dateTo: z.coerce.number().int().optional(),
});

inventoryRoutes.get('/movements', async (c) => {
  const opts = movementsQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user');
  const movements = await listMovementsService({ repo, actor }, opts);
  return c.json({ movements });
});

const transfersQuerySchema = z.object({
  branchId: z.string().optional(),
  dateFrom: z.coerce.number().int().optional(),
  dateTo: z.coerce.number().int().optional(),
});

inventoryRoutes.get('/transfers', async (c) => {
  const opts = transfersQuerySchema.parse(Object.fromEntries(new URL(c.req.url).searchParams));
  const repo = createInventoryRepo(createDb(c.env.DB));
  const actor = c.get('user');
  const transfers = await listTransfersService({ repo, actor }, opts);
  return c.json({ transfers });
});
```

- [ ] **Step 5: Run — verify pass**

Run: `pnpm --filter @crm/api test -- --run movements`
Expected: PASS (3 tests).

- [ ] **Step 6: Re-enable any audit-log assertion deferred from T12**

If you commented out the "records movement audit log" assertion in T12: re-enable it and re-run `--run adjust`. Should now pass.

---

### Task T15: applySaleDeduction (B2 hook)

**Files:**
- Create: `apps/api/src/modules/inventory/__tests__/sale-deduction.test.ts`
- Modify: `apps/api/src/modules/inventory/service.ts`

> No HTTP route — this is an internal service called by future B2 (Đơn hàng).

- [ ] **Step 1: Failing test**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createInventoryRepo } from '../repo.js';
import { applySaleDeductionService } from '../service.js';

const API = '/api/v1';

describe('applySaleDeduction', () => {
  it('decrements stock and writes sale movement', async () => {
    const { app, env, seeds } = await setupTestApp();
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
    const { models } = (await m.json()) as { models: { id: string }[] };
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${models[0].id}/variants`, {
      method: 'POST', body: JSON.stringify({ color: 'Bạc', sku: 'SALE-B', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
      method: 'POST', body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', delta: 3, reason: 'manual_in' }),
    });

    const db = createDb(env.DB as any);
    const repo = createInventoryRepo(db);
    await applySaleDeductionService(
      { repo, actor: { id: seeds.superAdmin.id, role: 'super_admin', branchId: null, username: 'ceo' } as any },
      { itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', qty: 1, refLeadId: 'lead-test' },
    );

    const inv = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory?branchId=cs1`);
    const body = (await inv.json()) as { items: Array<{ itemId: string; quantity: number }> };
    expect(body.items.find((x) => x.itemId === variant.id)?.quantity).toBe(2);

    const mv = await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/movements?reason=sale`);
    const mvBody = (await mv.json()) as { movements: Array<{ refType: string; refId: string }> };
    expect(mvBody.movements[0].refType).toBe('lead');
    expect(mvBody.movements[0].refId).toBe('lead-test');
  });

  it('throws OUT_OF_STOCK when insufficient', async () => {
    const { app, env, seeds } = await setupTestApp();
    const m = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models`);
    const { models } = (await m.json()) as { models: { id: string }[] };
    const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${models[0].id}/variants`, {
      method: 'POST', body: JSON.stringify({ color: 'Tím', sku: 'SALE-T', sortOrder: 0 }),
    });
    const { variant } = (await v.json()) as { variant: { id: string } };
    const db = createDb(env.DB as any);
    const repo = createInventoryRepo(db);
    await expect(
      applySaleDeductionService(
        { repo, actor: { id: seeds.superAdmin.id, role: 'super_admin', branchId: null, username: 'ceo' } as any },
        { itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', qty: 1, refLeadId: 'lead-x' },
      ),
    ).rejects.toMatchObject({ code: 'out_of_stock' });
  });
});
```

- [ ] **Step 2: Run — verify fail**

Run: `pnpm --filter @crm/api test -- --run sale-deduction`
Expected: FAIL.

- [ ] **Step 3: Implement service**

Append to `service.ts`:

```ts
import { AppError } from '../../lib/errors.js';
import type { ItemType } from '@crm/shared';

export async function applySaleDeductionService(
  deps: InventoryServiceDeps,
  input: { itemType: ItemType; itemId: string; branchId: string; qty: number; refLeadId: string },
): Promise<void> {
  const now = Date.now();
  const ok = await deps.repo.tryDecrement(input.itemType, input.itemId, input.branchId, input.qty, now);
  if (!ok) {
    const cur = await deps.repo.getRow(input.itemType, input.itemId, input.branchId);
    throw new AppError(400, 'out_of_stock', 'Insufficient stock for sale', { available: cur?.quantity ?? 0 });
  }
  await deps.repo.insertMovement({
    id: newId(),
    itemType: input.itemType,
    itemId: input.itemId,
    branchId: input.branchId,
    delta: -input.qty,
    reason: 'sale',
    refType: 'lead',
    refId: input.refLeadId,
    userId: deps.actor.id,
    note: null,
    createdAt: now,
  });
}
```

- [ ] **Step 4: Run — verify pass**

Run: `pnpm --filter @crm/api test -- --run sale-deduction`
Expected: PASS (2 tests).

- [ ] **Step 5: Run full API suite**

Run: `pnpm --filter @crm/api test`
Expected: All tests pass.

- [ ] **Step 6: Patch catalog delete to enforce inventory check (revisit T7)**

Modify `deleteVariantService` and `deleteAccessoryService` in `apps/api/src/modules/catalog/service.ts` — add inventory check via a small helper:

```ts
import { inventory } from '@crm/db';
import { sql } from 'drizzle-orm';

async function totalQty(repo: CatalogServiceDeps['repo'], itemType: 'vehicle_variant'|'accessory', itemId: string): Promise<number> {
  // repo doesn't expose db — extend via adding a helper, OR pass db down. Simplest: extend repo.
  // (Refactor: add `repo.getInventoryTotal(itemType, itemId)` reading sum of `quantity` from inventory table.)
}
```

Add to `catalog/repo.ts`:

```ts
async getInventoryTotal(itemType: 'vehicle_variant' | 'accessory', itemId: string): Promise<number> {
  const result = await db
    .select({ total: sql<number>`COALESCE(SUM(quantity), 0)` })
    .from(inventory)
    .where(and(eq(inventory.itemType, itemType), eq(inventory.itemId, itemId)));
  return result[0]?.total ?? 0;
},
```

Update imports in `catalog/repo.ts` to include `inventory` and `sql`.

Update `deleteVariantService`:

```ts
const total = await deps.repo.getInventoryTotal('vehicle_variant', id);
if (total > 0) {
  await deps.repo.updateVariant(id, { active: false, updatedAt: Date.now() });
  return { result: 'deactivated' };
}
await deps.repo.deleteVariant(id);
return { result: 'deleted' };
```

Same shape for `deleteAccessoryService`.

> We don't yet check `lead_purchases` reference for variants because `lead_purchases` references `vehicleModelId` (model, not variant). For models, future B2 will tie purchases to variants — at that point add the check.

- [ ] **Step 7: Add 1 test for delete-with-stock**

Add to `variants.test.ts`:

```ts
it('delete soft-deactivates when stock > 0', async () => {
  const { app, env, seeds } = await setupTestApp();
  const modelId = await getFirstVehicleModelId(app, env, seeds.superAdmin.id);
  const v = await authedFetch(app, env, seeds.superAdmin.id, `${API}/vehicle-models/${modelId}/variants`, {
    method: 'POST', body: JSON.stringify({ color: 'Tím', sku: 'DEL-T', sortOrder: 0 }),
  });
  const { variant } = (await v.json()) as { variant: { id: string } };
  await authedFetch(app, env, seeds.superAdmin.id, `${API}/inventory/adjust`, {
    method: 'POST', body: JSON.stringify({ itemType: 'vehicle_variant', itemId: variant.id, branchId: 'cs1', delta: 1, reason: 'manual_in' }),
  });
  const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/variants/${variant.id}`, { method: 'DELETE' });
  expect(res.status).toBe(200);
  const body = await res.json() as { result: string };
  expect(body.result).toBe('deactivated');
});
```

- [ ] **Step 8: Run all API tests**

Run: `pnpm --filter @crm/api test`
Expected: All pass.

---

## Phase 6 — Frontend

### Task T16: Add API hooks for variants/accessories/inventory

**Files:**
- Create: `apps/web/src/hooks/useCatalog.ts` (or extend existing if any)
- Create: `apps/web/src/hooks/useInventory.ts`

- [ ] **Step 1: Create hooks**

`apps/web/src/hooks/useCatalog.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface Variant {
  id: string; modelId: string; color: string; sku: string;
  priceOverride: number | null; sortOrder: number; active: boolean;
}
export interface ModelWithVariants {
  id: string; name: string; sku: string | null; basePrice: number | null;
  category: string | null; description: string | null; active: boolean; sortOrder: number;
  variants: Variant[];
}
export interface Accessory {
  id: string; sku: string; name: string; category: string | null;
  basePrice: number; description: string | null; active: boolean; sortOrder: number;
}

export const catalogKeys = {
  modelsWithVariants: ['catalog', 'models', 'with-variants'] as const,
  accessories: (q?: string) => ['catalog', 'accessories', q ?? ''] as const,
};

export function useModelsWithVariants() {
  return useQuery({
    queryKey: catalogKeys.modelsWithVariants,
    queryFn: () => api.get<{ models: ModelWithVariants[] }>('/vehicle-models?include=variants'),
  });
}

export function useAccessories(q?: string) {
  return useQuery({
    queryKey: catalogKeys.accessories(q),
    queryFn: () => api.get<{ accessories: Accessory[] }>(`/accessories${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  });
}

export function useCreateVariant(modelId: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { color: string; sku: string; priceOverride?: number; sortOrder?: number }) =>
      api.post(`/vehicle-models/${modelId}/variants`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'models'] }),
  });
}

export function useUpdateVariant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      api.patch(`/variants/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'models'] }),
  });
}

export function useDeleteVariant() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ result: string }>(`/variants/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'models'] }),
  });
}

export function useCreateAccessory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: Omit<Accessory, 'id'>) => api.post('/accessories', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'accessories'] }),
  });
}

export function useUpdateAccessory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Partial<Accessory>) =>
      api.patch(`/accessories/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'accessories'] }),
  });
}

export function useDeleteAccessory() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ result: string }>(`/accessories/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['catalog', 'accessories'] }),
  });
}
```

`apps/web/src/hooks/useInventory.ts`:

```ts
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface InventoryItem {
  itemType: 'vehicle_variant' | 'accessory';
  itemId: string;
  branchId: string;
  quantity: number;
  updatedAt: number;
  sku: string | null;
  name: string | null;
  modelId: string | null;
}

export interface Movement {
  id: string; itemType: string; itemId: string; branchId: string;
  delta: number; reason: string; refType: string | null; refId: string | null;
  userId: string; note: string | null; createdAt: number;
}

export interface Transfer {
  id: string; fromBranchId: string; toBranchId: string;
  itemType: string; itemId: string; quantity: number;
  note: string | null; createdBy: string; createdAt: number;
}

export const invKeys = {
  list: (params: Record<string, string | undefined>) => ['inv', 'list', params] as const,
  movements: (params: Record<string, string | undefined>) => ['inv', 'movements', params] as const,
  transfers: (params: Record<string, string | undefined>) => ['inv', 'transfers', params] as const,
};

function qs(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  if (!entries.length) return '';
  return '?' + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
}

export function useInventoryList(params: { branchId?: string; itemType?: string; q?: string; lowStockThreshold?: number }) {
  return useQuery({
    queryKey: invKeys.list(params as any),
    queryFn: () => api.get<{ items: InventoryItem[] }>(`/inventory${qs(params)}`),
  });
}

export function useAdjustStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { itemType: string; itemId: string; branchId: string; delta: number; reason: string; note?: string }) =>
      api.post('/inventory/adjust', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inv'] });
    },
  });
}

export function useCreateTransfer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: { fromBranchId: string; toBranchId: string; itemType: string; itemId: string; quantity: number; note?: string }) =>
      api.post('/inventory/transfers', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inv'] });
    },
  });
}

export function useMovements(params: { branchId?: string; itemType?: string; itemId?: string; reason?: string }) {
  return useQuery({
    queryKey: invKeys.movements(params),
    queryFn: () => api.get<{ movements: Movement[] }>(`/inventory/movements${qs(params)}`),
  });
}

export function useTransfers(params: { branchId?: string }) {
  return useQuery({
    queryKey: invKeys.transfers(params),
    queryFn: () => api.get<{ transfers: Transfer[] }>(`/inventory/transfers${qs(params)}`),
  });
}
```

- [ ] **Step 2: Verify typecheck**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS.

---

### Task T17: Extend VehicleModelsAdminPage with variants editor

**Files:**
- Modify: `apps/web/src/pages/VehicleModelsAdminPage.tsx`

> The existing page lists models via `useQuery({ queryKey: ['vehicle-models'] })`. We need to switch to `useModelsWithVariants()` and add expand/collapse for variants.

- [ ] **Step 1: Replace data hook**

Replace existing `useQuery` block with:

```tsx
import { useModelsWithVariants, useCreateVariant, useUpdateVariant, useDeleteVariant } from '@/hooks/useCatalog';
// ...
const { data, isLoading } = useModelsWithVariants();
const models = data?.models ?? [];
```

Update the `VehicleModel` interface in the file or import the typed `ModelWithVariants`.

- [ ] **Step 2: Add expand-row state**

```tsx
const [expandedId, setExpandedId] = useState<string | null>(null);
```

- [ ] **Step 3: Render variants under each row**

Inside the existing model row map, after the row JSX, conditionally render a sub-table:

```tsx
{expandedId === model.id && (
  <Card className="mt-2 ml-6 p-3">
    <div className="flex items-center justify-between mb-2">
      <h4 className="font-semibold">Biến thể</h4>
      <Button size="sm" onClick={() => openCreateVariant(model.id)}>
        <Plus className="h-3 w-3 mr-1" /> Thêm màu
      </Button>
    </div>
    <table className="w-full text-sm">
      <thead><tr className="text-left text-muted-foreground">
        <th>Màu</th><th>SKU</th><th>Giá riêng</th><th>Thứ tự</th><th>Trạng thái</th><th></th>
      </tr></thead>
      <tbody>
        {model.variants.map((v) => (
          <tr key={v.id} className="border-t">
            <td>{v.color}</td>
            <td className="font-mono text-xs">{v.sku}</td>
            <td>{v.priceOverride != null ? formatVND(v.priceOverride) : <span className="text-muted-foreground">—</span>}</td>
            <td>{v.sortOrder}</td>
            <td>{v.active ? <Badge>Đang bán</Badge> : <Badge variant="secondary">Tạm dừng</Badge>}</td>
            <td className="text-right">
              <Button size="icon" variant="ghost" onClick={() => openEditVariant(v)}>
                <Pencil className="h-3 w-3" />
              </Button>
            </td>
          </tr>
        ))}
        {model.variants.length === 0 && (
          <tr><td colSpan={6} className="text-center text-muted-foreground py-2">Chưa có biến thể nào</td></tr>
        )}
      </tbody>
    </table>
  </Card>
)}
```

Add toggle button on the main row: `<Button onClick={() => setExpandedId(expandedId === model.id ? null : model.id)}>...</Button>`.

- [ ] **Step 4: Add variant create/edit dialog**

Add a separate dialog or extend the existing one. State: `variantDialogOpen`, `editingVariant`, fields `color`, `variantSku`, `variantPriceOverride`, `variantSortOrder`, `variantActive`.

Submit handler uses `useCreateVariant(modelId)` or `useUpdateVariant()`.

Skeleton:

```tsx
const createVariantMut = useCreateVariant(variantModelId ?? '');
const updateVariantMut = useUpdateVariant();
const deleteVariantMut = useDeleteVariant();
// dialog body: Input for color, sku (auto uppercase), priceOverride (optional), sortOrder
```

- [ ] **Step 5: Manual smoke test**

Run dev: `pnpm dev`
Open `http://localhost:5173/admin/vehicle-models` as `ceo` / `ChangeMe123` (super_admin).
- Click expand on any model → see "Chưa có biến thể nào".
- Click "Thêm màu", fill form with color "Đen" sku "KLARA-S-DEN" → save.
- Verify variant appears.
- Edit variant priceOverride → save → verify update.

- [ ] **Step 6: Verify build**

Run: `pnpm --filter @crm/web build`
Expected: PASS.

---

### Task T18: AccessoriesAdminPage

**Files:**
- Create: `apps/web/src/pages/AccessoriesAdminPage.tsx`
- Modify: `apps/web/src/router.tsx` (or wherever routes live — see existing `/admin/vehicle-models` route)

- [ ] **Step 1: Create page**

Pattern: copy `VehicleModelsAdminPage.tsx` shape, adapt to `accessories` API. Fields: SKU, Tên, Category, Giá, Mô tả, Active. Include search input bound to `q` query param.

```tsx
import { useState } from 'react';
import { Plus, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useAccessories, useCreateAccessory, useUpdateAccessory, useDeleteAccessory, type Accessory } from '@/hooks/useCatalog';

function formatVND(n: number) { return n.toLocaleString('vi-VN') + ' đ'; }

export function AccessoriesAdminPage() {
  const [q, setQ] = useState('');
  const { data, isLoading } = useAccessories(q || undefined);
  const create = useCreateAccessory();
  const update = useUpdateAccessory();
  const remove = useDeleteAccessory();

  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<Accessory | null>(null);
  const [form, setForm] = useState<Omit<Accessory, 'id'>>({
    sku: '', name: '', category: null, basePrice: 0, description: null, active: true, sortOrder: 0,
  });

  function reset() {
    setForm({ sku: '', name: '', category: null, basePrice: 0, description: null, active: true, sortOrder: 0 });
    setEditing(null);
  }
  function openCreate() { reset(); setOpen(true); }
  function openEdit(a: Accessory) { setEditing(a); setForm({ ...a }); setOpen(true); }
  function submit() {
    if (editing) update.mutate({ id: editing.id, ...form }, { onSuccess: () => setOpen(false) });
    else create.mutate(form, { onSuccess: () => setOpen(false) });
  }

  return (
    <div className="p-4 space-y-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-semibold">Phụ kiện</h1>
        <Button onClick={openCreate}><Plus className="h-4 w-4 mr-2" />Thêm phụ kiện</Button>
      </div>
      <Input placeholder="Tìm SKU hoặc tên..." value={q} onChange={(e) => setQ(e.target.value)} />
      {isLoading && <div>Đang tải...</div>}
      <table className="w-full">
        <thead><tr className="text-left text-muted-foreground">
          <th>SKU</th><th>Tên</th><th>Danh mục</th><th>Giá</th><th>TT</th><th></th>
        </tr></thead>
        <tbody>
          {data?.accessories.map((a) => (
            <tr key={a.id} className="border-t">
              <td className="font-mono text-xs">{a.sku}</td>
              <td>{a.name}</td>
              <td>{a.category ?? '—'}</td>
              <td>{formatVND(a.basePrice)}</td>
              <td>{a.active ? <Badge>Bán</Badge> : <Badge variant="secondary">Dừng</Badge>}</td>
              <td className="text-right space-x-1">
                <Button size="icon" variant="ghost" onClick={() => openEdit(a)}><Pencil className="h-3 w-3" /></Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>{editing ? 'Sửa phụ kiện' : 'Thêm phụ kiện'}</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>SKU</Label><Input value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value.toUpperCase() })} /></div>
            <div><Label>Tên</Label><Input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            <div><Label>Danh mục</Label><Input value={form.category ?? ''} onChange={(e) => setForm({ ...form, category: e.target.value || null })} /></div>
            <div><Label>Giá (VND)</Label><Input type="number" value={form.basePrice} onChange={(e) => setForm({ ...form, basePrice: Number(e.target.value) })} /></div>
            <div><Label>Mô tả</Label><Input value={form.description ?? ''} onChange={(e) => setForm({ ...form, description: e.target.value || null })} /></div>
            <Button onClick={submit}>Lưu</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

- [ ] **Step 2: Wire route**

Locate `apps/web/src/router.tsx` and follow the pattern of `vehicleModelsRoute`. Add:

```tsx
import { AccessoriesAdminPage } from '@/pages/AccessoriesAdminPage';

const accessoriesRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/accessories',
  component: AccessoriesAdminPage,
});
```

Add to the route tree wherever `vehicleModelsRoute` is added.

- [ ] **Step 3: Smoke test**

`pnpm dev`, log in as super_admin, navigate to `/admin/accessories` (URL bar — sidebar comes in T23).
Create a "Mũ bảo hiểm đỏ" / `HELMET-RED` / 350000 → verify list updates.

---

### Task T19: InventoryPage — list + adjust dialog

**Files:**
- Create: `apps/web/src/pages/InventoryPage.tsx`
- Modify: `apps/web/src/router.tsx`

- [ ] **Step 1: Create page**

```tsx
import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { useInventoryList, useAdjustStock, type InventoryItem } from '@/hooks/useInventory';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface Branch { id: string; code: string; name: string }

function useBranches() {
  return useQuery({ queryKey: ['branches'], queryFn: () => api.get<{ branches: Branch[] }>('/branches') });
}

export function InventoryPage() {
  const { user } = useAuth();
  const isSuper = user?.role === 'super_admin';
  const canWrite = isSuper || user?.role === 'admin';
  const branchesQ = useBranches();
  const [branchId, setBranchId] = useState<string | undefined>(isSuper ? undefined : user?.branchId ?? undefined);
  const [itemType, setItemType] = useState<string | undefined>(undefined);
  const [q, setQ] = useState('');
  const [lowStock, setLowStock] = useState(false);

  const list = useInventoryList({ branchId, itemType, q: q || undefined, lowStockThreshold: lowStock ? 2 : undefined });
  const adjust = useAdjustStock();

  const [adjOpen, setAdjOpen] = useState(false);
  const [adjItem, setAdjItem] = useState<InventoryItem | null>(null);
  const [delta, setDelta] = useState(0);
  const [reason, setReason] = useState<'manual_in' | 'manual_out' | 'adjustment'>('manual_in');
  const [note, setNote] = useState('');

  function openAdj(item: InventoryItem) {
    setAdjItem(item); setDelta(0); setReason('manual_in'); setNote(''); setAdjOpen(true);
  }
  function submitAdj() {
    if (!adjItem) return;
    adjust.mutate(
      { itemType: adjItem.itemType, itemId: adjItem.itemId, branchId: adjItem.branchId, delta, reason, note: note || undefined },
      { onSuccess: () => setAdjOpen(false) },
    );
  }

  return (
    <div className="p-4 space-y-3">
      <h1 className="text-2xl font-semibold">Tồn kho</h1>
      <div className="flex gap-2 flex-wrap">
        {isSuper && (
          <select className="border rounded px-2 py-1" value={branchId ?? ''} onChange={(e) => setBranchId(e.target.value || undefined)}>
            <option value="">Tất cả CN</option>
            {branchesQ.data?.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
        )}
        <select className="border rounded px-2 py-1" value={itemType ?? ''} onChange={(e) => setItemType(e.target.value || undefined)}>
          <option value="">Tất cả loại</option>
          <option value="vehicle_variant">Xe</option>
          <option value="accessory">Phụ kiện</option>
        </select>
        <Input placeholder="Tìm SKU/tên..." value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        <label className="flex items-center gap-1 text-sm">
          <input type="checkbox" checked={lowStock} onChange={(e) => setLowStock(e.target.checked)} />
          Sắp hết (≤ 2)
        </label>
      </div>
      <table className="w-full text-sm">
        <thead><tr className="text-left text-muted-foreground">
          <th>SKU</th><th>Tên</th><th>Loại</th><th>CN</th><th>Tồn</th><th></th>
        </tr></thead>
        <tbody>
          {list.data?.items.map((it) => (
            <tr key={`${it.itemType}-${it.itemId}-${it.branchId}`} className="border-t">
              <td className="font-mono text-xs">{it.sku ?? '—'}</td>
              <td>{it.name ?? '—'}</td>
              <td>{it.itemType === 'vehicle_variant' ? 'Xe' : 'Phụ kiện'}</td>
              <td>{it.branchId}</td>
              <td>
                {it.quantity}
                {it.quantity <= 2 && <Badge variant="destructive" className="ml-2">Sắp hết</Badge>}
              </td>
              <td className="text-right">
                {canWrite && (it.branchId === user?.branchId || isSuper) && (
                  <Button size="sm" variant="outline" onClick={() => openAdj(it)}>+/-</Button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <Dialog open={adjOpen} onOpenChange={setAdjOpen}>
        <DialogContent>
          <DialogHeader><DialogTitle>Điều chỉnh tồn — {adjItem?.name} ({adjItem?.branchId})</DialogTitle></DialogHeader>
          <div className="space-y-3">
            <div><Label>Delta (+/-)</Label><Input type="number" value={delta} onChange={(e) => setDelta(Number(e.target.value))} /></div>
            <div>
              <Label>Lý do</Label>
              <select className="border rounded px-2 py-1 w-full" value={reason} onChange={(e) => setReason(e.target.value as any)}>
                <option value="manual_in">Nhập về</option>
                <option value="manual_out">Xuất tay</option>
                <option value="adjustment">Điều chỉnh kiểm kê</option>
              </select>
            </div>
            <div><Label>Ghi chú {reason === 'adjustment' && <span className="text-destructive">*</span>}</Label>
              <Input value={note} onChange={(e) => setNote(e.target.value)} />
            </div>
            <Button
              disabled={delta === 0 || (reason === 'adjustment' && !note.trim())}
              onClick={submitAdj}
            >Lưu</Button>
            {adjust.error && <div className="text-destructive text-sm">{(adjust.error as any).message}</div>}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

- [ ] **Step 2: Add route**

In `router.tsx`:

```tsx
import { InventoryPage } from '@/pages/InventoryPage';
const inventoryRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/inventory',
  component: InventoryPage,
});
```

Wire into the tree.

- [ ] **Step 3: Smoke test**

`pnpm dev`. Log in as `admin.cs1` (or whichever admin in seed). Navigate `/inventory`. Verify only `cs1` rows show. Try `+/-` to add 5 stock to a variant. Refresh — quantity = 5.

---

### Task T20: InventoryPage — transfer dialog

**Files:**
- Modify: `apps/web/src/pages/InventoryPage.tsx`

- [ ] **Step 1: Add transfer state and dialog**

Add `useCreateTransfer` import and a new dialog for transfers. Trigger button on each row (next to `+/-`):

```tsx
{canWrite && (it.branchId === user?.branchId || isSuper) && (
  <Button size="sm" variant="outline" onClick={() => openXfer(it)}>Chuyển</Button>
)}
```

State + dialog body:

```tsx
const [xferOpen, setXferOpen] = useState(false);
const [xferItem, setXferItem] = useState<InventoryItem | null>(null);
const [toBranch, setToBranch] = useState('');
const [xferQty, setXferQty] = useState(1);
const [xferNote, setXferNote] = useState('');
const xfer = useCreateTransfer();

function openXfer(it: InventoryItem) {
  setXferItem(it); setToBranch(''); setXferQty(1); setXferNote(''); setXferOpen(true);
}
function submitXfer() {
  if (!xferItem) return;
  xfer.mutate(
    { fromBranchId: xferItem.branchId, toBranchId: toBranch, itemType: xferItem.itemType, itemId: xferItem.itemId, quantity: xferQty, note: xferNote || undefined },
    { onSuccess: () => setXferOpen(false) },
  );
}
```

Dialog body with branch dropdown excluding `xferItem.branchId`, qty input with max = `xferItem.quantity`, note input. Submit button disabled if no toBranch or qty <= 0 or qty > available.

- [ ] **Step 2: Smoke test**

Add 5 stock to `cs1` variant; transfer 2 to `cs2` (super_admin only). Verify both branches reflect.

---

### Task T21: InventoryTransfersPage

**Files:**
- Create: `apps/web/src/pages/InventoryTransfersPage.tsx`
- Modify: `apps/web/src/router.tsx`

- [ ] **Step 1: Create page**

```tsx
import { useTransfers } from '@/hooks/useInventory';
export function InventoryTransfersPage() {
  const { data, isLoading } = useTransfers({});
  return (
    <div className="p-4 space-y-3">
      <h1 className="text-2xl font-semibold">Phiếu chuyển kho</h1>
      {isLoading && <div>Đang tải...</div>}
      <table className="w-full text-sm">
        <thead><tr className="text-left text-muted-foreground">
          <th>Ngày</th><th>Từ</th><th>Đến</th><th>Loại</th><th>SL</th><th>Người tạo</th><th>Ghi chú</th>
        </tr></thead>
        <tbody>
          {data?.transfers.map((t) => (
            <tr key={t.id} className="border-t">
              <td>{new Date(t.createdAt).toLocaleString('vi-VN')}</td>
              <td>{t.fromBranchId}</td>
              <td>{t.toBranchId}</td>
              <td>{t.itemType === 'vehicle_variant' ? 'Xe' : 'Phụ kiện'}</td>
              <td>{t.quantity}</td>
              <td>{t.createdBy}</td>
              <td>{t.note ?? '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
```

- [ ] **Step 2: Add route `/inventory/transfers`**

- [ ] **Step 3: Smoke test** — visit, see history.

---

### Task T22: InventoryMovementsPage

**Files:**
- Create: `apps/web/src/pages/InventoryMovementsPage.tsx`
- Modify: `router.tsx`

- [ ] **Step 1: Create page**

Pattern same as Transfers. Show timeline of movements with filter (`reason` dropdown). Use `useMovements()`.

- [ ] **Step 2: Route `/inventory/movements`**

- [ ] **Step 3: Smoke test**

---

### Task T23: Sidebar grouping

**Files:**
- Modify: `apps/web/src/components/layout/Sidebar.tsx`

- [ ] **Step 1: Extend `NavItem.to` union**

Add to the union: `| '/admin/accessories' | '/inventory' | '/inventory/transfers' | '/inventory/movements'`.

- [ ] **Step 2: Add icons**

```tsx
import { Boxes, Package, ArrowRightLeft, History } from 'lucide-react';
```

- [ ] **Step 3: Add NAV entries**

```tsx
{ to: '/admin/accessories', label: 'Phụ kiện', icon: Package, roles: ['super_admin', 'admin'], group: 'admin' },
{ to: '/inventory', label: 'Tồn kho', icon: Boxes, roles: ['super_admin', 'admin', 'marketing', 'sale'], group: 'admin' },
{ to: '/inventory/transfers', label: 'Phiếu chuyển', icon: ArrowRightLeft, roles: ['super_admin', 'admin'], group: 'admin' },
{ to: '/inventory/movements', label: 'Lịch sử kho', icon: History, roles: ['super_admin', 'admin'], group: 'admin' },
```

- [ ] **Step 4: Smoke test**

`pnpm dev`. Log in as each role:
- super_admin: sees all 4 new items.
- admin: sees all 4.
- marketing/sale: sees only "Tồn kho".

---

## Phase 7 — E2E + verification

### Task T24: Playwright E2E happy-path

**Files:**
- Create: `e2e/tests/inventory.spec.ts`

- [ ] **Step 1: Write test**

```ts
import { test, expect } from '@playwright/test';

test('inventory: create variant → adjust → transfer → audit', async ({ page }) => {
  // Login as super admin
  await page.goto('/login');
  await page.getByLabel(/Tên đăng nhập/i).fill('ceo');
  await page.getByLabel(/Mật khẩu/i).fill('ChangeMe123');
  await page.getByRole('button', { name: /Đăng nhập/i }).click();
  // Force change password handled by other tests; assume seeded admin already changed.

  // Navigate to vehicle models, create variant
  await page.goto('/admin/vehicle-models');
  // ... rest of flow: expand row, add variant, navigate to /inventory, adjust, transfer, view movements.
});
```

> Adapt selectors as needed; if seed has `mustChangePassword=true` for `ceo`, use the e2e helper that bypasses (look at existing `e2e/tests/leads.spec.ts` or similar for the auth pattern).

- [ ] **Step 2: Run e2e**

Run: `pnpm --filter @crm/e2e test inventory`
Expected: PASS.

- [ ] **Step 3: Final full check**

Run in parallel:
- `pnpm typecheck`
- `pnpm lint`
- `pnpm test`
- `pnpm format:check`

Expected: all green.

- [ ] **Step 4: Hand off to user**

Report status: tests passing, files staged but uncommitted (per no-commit policy). User decides commit boundaries.

---

## Risks during implementation

- **D1 transactions:** D1 doesn't support `BEGIN/COMMIT` from Workers; we rely on conditional UPDATE for atomicity. If you observe race conditions in tests (rare under Miniflare single-isolate), the `tryDecrement` pattern is the contract. `db.batch([...])` is available for batched statements but doesn't give true transactional isolation across statements.
- **Drizzle CHECK constraints:** Drizzle schema-side declarations for SQLite CHECK are limited. We enforce via SQL triggers in the migration. If a future `db:generate` regenerates `0006`, manually preserve the trigger statements.
- **Backfill SKU:** The diacritic REPLACE chain in T2 step 3 is best-effort. If existing seed data contains chars not handled, run a follow-up `UPDATE vehicle_models SET sku = ? WHERE id = ?` script against local D1.
- **Sidebar admin group bloat:** 4 new items in the admin group + existing 4 makes a long list. Consider a sub-section header "Hàng hóa" / "Tồn kho" later — not blocking, deferred.

## Done criteria

- All 4 new tables exist; CHECK triggers active.
- `vehicle_models.sku` populated; variants seeded from `lead_purchases` distinct colors.
- API endpoints listed in spec §3 are live and pass tests.
- Web pages: variants nested editor, accessories CRUD, inventory list+adjust+transfer, transfers list, movements log.
- RBAC enforced server-side and visually gated client-side.
- `applySaleDeduction()` exists and is unit-tested — ready for B2 to call.
- E2E happy-path passes.
- All quality gates (`typecheck`, `lint`, `test`, `format:check`) green.
- No commits made by automation; user controls when to commit.
