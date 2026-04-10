# Vehicle Model Management Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Allow Admin/SuperAdmin to manage vehicle models (add, edit, toggle active) from a dedicated admin page.

**Architecture:** Expand the existing catalog module with repo/service layers following the branches module pattern. Add a new admin page in the web app with table + dialog UI. Use `requireRole('super_admin', 'admin')` for access control.

**Tech Stack:** Hono API, Drizzle ORM, React + TanStack Query, shadcn/ui, Zod validation

**Spec:** `docs/superpowers/specs/2026-04-11-vehicle-model-management-design.md`

---

### Task 1: Add DB types for vehicle models

**Files:**
- Modify: `packages/db/src/index.ts:18-32`

- [ ] **Step 1: Add VehicleModelRow and VehicleModelInsert types**

Add to `packages/db/src/index.ts` after the existing type imports:

```typescript
import {
  branches as branchesTable,
  users as usersTable,
  leads as leadsTable,
  customers as customersTable,
  vehicleModels as vehicleModelsTable,
} from './schema.js';

// ... existing types ...
export type VehicleModelRow = typeof vehicleModelsTable.$inferSelect;
export type VehicleModelInsert = typeof vehicleModelsTable.$inferInsert;
```

- [ ] **Step 2: Verify types compile**

Run: `pnpm --filter @crm/db typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add packages/db/src/index.ts
git commit -m "feat(db): add VehicleModelRow and VehicleModelInsert types"
```

---

### Task 2: Add shared Zod schemas for vehicle model input

**Files:**
- Create: `packages/shared/src/schemas/vehicle-model.ts`
- Modify: `packages/shared/src/schemas/index.ts:7`

- [ ] **Step 1: Create vehicle-model schema file**

Create `packages/shared/src/schemas/vehicle-model.ts`:

```typescript
import { z } from 'zod';

export const createVehicleModelInputSchema = z.object({
  name: z.string().min(1).max(100),
  category: z.enum(['scooter', 'motorbike']).nullable().optional(),
  basePrice: z.number().int().nonnegative().nullable().optional(),
  sortOrder: z.number().int().nonnegative().default(0),
});
export type CreateVehicleModelInput = z.infer<typeof createVehicleModelInputSchema>;

export const updateVehicleModelInputSchema = createVehicleModelInputSchema.partial();
export type UpdateVehicleModelInput = z.infer<typeof updateVehicleModelInputSchema>;
```

- [ ] **Step 2: Export from schemas index**

Add to `packages/shared/src/schemas/index.ts`:

```typescript
export * from './vehicle-model.js';
```

- [ ] **Step 3: Verify types compile**

Run: `pnpm --filter @crm/shared typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add packages/shared/src/schemas/vehicle-model.ts packages/shared/src/schemas/index.ts
git commit -m "feat(shared): add vehicle model input schemas"
```

---

### Task 3: Add catalog repo

**Files:**
- Create: `apps/api/src/modules/catalog/repo.ts`

- [ ] **Step 1: Create catalog repo**

Create `apps/api/src/modules/catalog/repo.ts` following the branches repo pattern (`apps/api/src/modules/branches/repo.ts`):

```typescript
import { eq } from 'drizzle-orm';
import { vehicleModels, type VehicleModelRow, type VehicleModelInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export function createCatalogRepo(db: AppDb) {
  return {
    async listVehicleModels(): Promise<VehicleModelRow[]> {
      return db.select().from(vehicleModels).orderBy(vehicleModels.sortOrder);
    },

    async getVehicleModelById(id: string): Promise<VehicleModelRow | undefined> {
      return db.query.vehicleModels.findFirst({ where: eq(vehicleModels.id, id) });
    },

    async getVehicleModelByName(name: string): Promise<VehicleModelRow | undefined> {
      return db.query.vehicleModels.findFirst({ where: eq(vehicleModels.name, name) });
    },

    async createVehicleModel(row: VehicleModelInsert): Promise<VehicleModelRow> {
      await db.insert(vehicleModels).values(row);
      const created = await db.query.vehicleModels.findFirst({ where: eq(vehicleModels.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },

    async updateVehicleModel(id: string, patch: Partial<VehicleModelInsert>): Promise<void> {
      await db.update(vehicleModels).set(patch).where(eq(vehicleModels.id, id));
    },
  };
}
```

- [ ] **Step 2: Verify types compile**

Run: `pnpm --filter @crm/api typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/catalog/repo.ts
git commit -m "feat(api): add catalog repo for vehicle models"
```

---

### Task 4: Add catalog service

**Files:**
- Create: `apps/api/src/modules/catalog/service.ts`

- [ ] **Step 1: Create catalog service**

Create `apps/api/src/modules/catalog/service.ts` following `apps/api/src/modules/branches/service.ts` pattern:

```typescript
import { newId } from '@crm/shared/utils/ulid';
import { NotFoundError, ConflictError } from '../../lib/errors.js';
import type { createCatalogRepo } from './repo.js';
import type { CreateVehicleModelInput, UpdateVehicleModelInput } from '@crm/shared';

export interface CatalogServiceDeps {
  repo: ReturnType<typeof createCatalogRepo>;
}

export async function listVehicleModelsService(deps: CatalogServiceDeps) {
  return deps.repo.listVehicleModels();
}

export async function createVehicleModelService(
  deps: CatalogServiceDeps,
  input: CreateVehicleModelInput,
) {
  const existing = await deps.repo.getVehicleModelByName(input.name);
  if (existing) throw new ConflictError(`Vehicle model "${input.name}" already exists`);

  return deps.repo.createVehicleModel({
    id: newId(),
    name: input.name,
    category: input.category ?? null,
    basePrice: input.basePrice ?? null,
    active: true,
    sortOrder: input.sortOrder ?? 0,
  });
}

export async function updateVehicleModelService(
  deps: CatalogServiceDeps,
  id: string,
  input: UpdateVehicleModelInput,
) {
  const existing = await deps.repo.getVehicleModelById(id);
  if (!existing) throw new NotFoundError('Vehicle model not found');

  if (input.name && input.name !== existing.name) {
    const dup = await deps.repo.getVehicleModelByName(input.name);
    if (dup) throw new AppError(409, 'DUPLICATE_NAME', `Vehicle model "${input.name}" already exists`);
  }

  await deps.repo.updateVehicleModel(id, input);
}

export async function toggleVehicleModelActiveService(
  deps: CatalogServiceDeps,
  id: string,
) {
  const existing = await deps.repo.getVehicleModelById(id);
  if (!existing) throw new NotFoundError('Vehicle model not found');

  await deps.repo.updateVehicleModel(id, { active: !existing.active });
  return { active: !existing.active };
}
```

- [ ] **Step 2: Verify types compile**

Run: `pnpm --filter @crm/api typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/catalog/service.ts
git commit -m "feat(api): add catalog service for vehicle models"
```

---

### Task 5: Expand catalog routes with CRUD endpoints

**Files:**
- Modify: `apps/api/src/modules/catalog/routes.ts`

- [ ] **Step 1: Rewrite catalog routes to include CRUD**

Replace the entire content of `apps/api/src/modules/catalog/routes.ts`. The existing GET `/vehicle-models` stays but uses the new service. Add POST, PATCH, and toggle-active endpoints with `requireRole('super_admin', 'admin')`:

```typescript
import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { leadSources, systemSettings } from '@crm/db';
import { createCatalogRepo } from './repo.js';
import {
  createVehicleModelInputSchema,
  updateVehicleModelInputSchema,
} from '@crm/shared';
import {
  listVehicleModelsService,
  createVehicleModelService,
  updateVehicleModelService,
  toggleVehicleModelActiveService,
} from './service.js';

export const catalogRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

catalogRoutes.use('*', requireAuth);

// Lead sources
catalogRoutes.get('/lead-sources', async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.select().from(leadSources);
  return c.json({ sources: rows });
});

// Vehicle models — list
catalogRoutes.get('/vehicle-models', async (c) => {
  const repo = createCatalogRepo(createDb(c.env.DB));
  const rows = await listVehicleModelsService({ repo });
  return c.json({ models: rows });
});

// Vehicle models — create (admin only)
catalogRoutes.post('/vehicle-models', requireRole('super_admin', 'admin'), async (c) => {
  const input = createVehicleModelInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  const row = await createVehicleModelService({ repo }, input);
  return c.json({ model: row }, 201);
});

// Vehicle models — update (admin only)
catalogRoutes.patch('/vehicle-models/:id', requireRole('super_admin', 'admin'), async (c) => {
  const id = c.req.param('id');
  const input = updateVehicleModelInputSchema.parse(await c.req.json());
  const repo = createCatalogRepo(createDb(c.env.DB));
  await updateVehicleModelService({ repo }, id, input);
  return c.json({ ok: true });
});

// Vehicle models — toggle active (admin only)
catalogRoutes.patch('/vehicle-models/:id/toggle-active', requireRole('super_admin', 'admin'), async (c) => {
  const id = c.req.param('id');
  const repo = createCatalogRepo(createDb(c.env.DB));
  const result = await toggleVehicleModelActiveService({ repo }, id);
  return c.json(result);
});

// System settings (SuperAdmin only for write)
catalogRoutes.get('/settings', requireRole('super_admin'), async (c) => {
  const db = createDb(c.env.DB);
  const rows = await db.select().from(systemSettings);
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  return c.json({ settings: map });
});

catalogRoutes.patch('/settings', requireRole('super_admin'), async (c) => {
  const body = z.record(z.string(), z.string()).parse(await c.req.json());
  const db = createDb(c.env.DB);
  const now = Date.now();
  for (const [key, value] of Object.entries(body)) {
    await db
      .insert(systemSettings)
      .values({ key, value, updatedAt: now })
      .onConflictDoUpdate({ target: systemSettings.key, set: { value, updatedAt: now } });
  }
  return c.json({ ok: true });
});
```

- [ ] **Step 2: Verify types compile**

Run: `pnpm --filter @crm/api typecheck`
Expected: PASS

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/catalog/routes.ts
git commit -m "feat(api): add CRUD endpoints for vehicle models"
```

---

### Task 6: Add API integration tests for vehicle model CRUD

**Files:**
- Modify: `apps/api/src/__tests__/integration/catalog.test.ts` (extend existing file)

Uses `setupTestApp()` and `authedFetch()` from `apps/api/src/__tests__/helpers/testApp.ts`. Seed users: `seeds.superAdmin`, `seeds.adminCs1`, `seeds.saleCs1A`. Seeded vehicle model IDs are slugs like `feliz-s`.

- [ ] **Step 1: Add CRUD tests to existing catalog test file**

Append these tests inside the existing `describe('catalog API', ...)` block in `apps/api/src/__tests__/integration/catalog.test.ts`:

```typescript
  // --- Vehicle Models CRUD ---

  it('POST /vehicle-models creates a new model (admin)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/vehicle-models', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Test Model', category: 'scooter', basePrice: 25000000, sortOrder: 99 }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { model: any };
    expect(body.model.name).toBe('Test Model');
    expect(body.model.active).toBe(true);
  });

  it('POST /vehicle-models forbidden for sale role', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/vehicle-models', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Blocked', category: 'scooter' }),
    });
    expect(res.status).toBe(403);
  });

  it('POST /vehicle-models rejects duplicate name', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/vehicle-models', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name: 'Feliz S' }), // already seeded
    });
    expect(res.status).toBe(409);
  });

  it('PATCH /vehicle-models/:id updates model', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/vehicle-models/feliz-s', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ basePrice: 30000000 }),
    });
    expect(res.status).toBe(200);
  });

  it('PATCH toggle-active toggles model active status', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/vehicle-models/feliz-s/toggle-active', {
      method: 'PATCH',
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { active: boolean };
    expect(body.active).toBe(false);
  });
```

- [ ] **Step 2: Run tests to verify they pass**

Run: `pnpm --filter @crm/api test`
Expected: All new tests PASS

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/__tests__/integration/catalog.test.ts
git commit -m "test(api): add integration tests for vehicle model CRUD"
```

---

### Task 7: Add web admin page for vehicle models

**Files:**
- Create: `apps/web/src/pages/VehicleModelsAdminPage.tsx`

- [ ] **Step 1: Create the admin page component**

Create `apps/web/src/pages/VehicleModelsAdminPage.tsx`. Follow the `BranchesAdminPage.tsx` pattern — use `useQuery`/`useMutation` from TanStack Query, `api` from `@/lib/api`, shadcn `Button`/`Input`/`Label`/`Card` components.

Page includes:
- Header: "Quản lý dòng xe" + "Thêm dòng xe" button
- Table with columns: Tên, Danh mục, Giá cơ bản (formatted VND), Thứ tự, Trạng thái, Thao tác
- Inactive rows shown with `opacity-50` and "Đã ẩn" badge
- "Sửa" button opens edit dialog, "Ẩn/Hiện" button calls toggle-active
- Dialog for add/edit with fields: name, category (select), basePrice (number), sortOrder (number)

```typescript
import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

interface VehicleModel {
  id: string;
  name: string;
  category: string | null;
  basePrice: number | null;
  active: boolean;
  sortOrder: number;
}

const CATEGORY_LABELS: Record<string, string> = {
  scooter: 'Xe ga',
  motorbike: 'Xe số / côn',
};

function formatVND(n: number | null) {
  if (n == null) return '—';
  return n.toLocaleString('vi-VN') + ' đ';
}

export function VehicleModelsAdminPage() {
  const qc = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ['vehicle-models'],
    queryFn: () => api.get<{ models: VehicleModel[] }>('/vehicle-models'),
  });

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [category, setCategory] = useState<string>('scooter');
  const [basePrice, setBasePrice] = useState('');
  const [sortOrder, setSortOrder] = useState('0');

  const createMut = useMutation({
    mutationFn: (body: object) => api.post<{ model: VehicleModel }>('/vehicle-models', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicle-models'] });
      closeDialog();
    },
  });

  const updateMut = useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Record<string, unknown>) =>
      api.patch(`/vehicle-models/${id}`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['vehicle-models'] });
      closeDialog();
    },
  });

  const toggleMut = useMutation({
    mutationFn: (id: string) => api.patch(`/vehicle-models/${id}/toggle-active`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['vehicle-models'] }),
  });

  function openCreate() {
    setEditingId(null);
    setName('');
    setCategory('scooter');
    setBasePrice('');
    setSortOrder('0');
    setDialogOpen(true);
  }

  function openEdit(m: VehicleModel) {
    setEditingId(m.id);
    setName(m.name);
    setCategory(m.category ?? 'scooter');
    setBasePrice(m.basePrice?.toString() ?? '');
    setSortOrder(m.sortOrder.toString());
    setDialogOpen(true);
  }

  function closeDialog() {
    setDialogOpen(false);
    setEditingId(null);
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const body = {
      name,
      category,
      basePrice: basePrice ? parseInt(basePrice, 10) : null,
      sortOrder: parseInt(sortOrder, 10) || 0,
    };
    if (editingId) {
      updateMut.mutate({ id: editingId, ...body });
    } else {
      createMut.mutate(body);
    }
  }

  const isPending = createMut.isPending || updateMut.isPending;

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold">Quản lý dòng xe</h1>
        <Button onClick={openCreate}>Thêm dòng xe</Button>
      </div>

      {isLoading && <p>Đang tải…</p>}

      <div className="overflow-x-auto rounded-md border">
        <table className="w-full text-sm">
          <thead className="border-b bg-muted/50">
            <tr>
              <th className="px-4 py-2 text-left font-medium">Tên</th>
              <th className="px-4 py-2 text-left font-medium">Danh mục</th>
              <th className="px-4 py-2 text-right font-medium">Giá cơ bản</th>
              <th className="px-4 py-2 text-center font-medium">Thứ tự</th>
              <th className="px-4 py-2 text-center font-medium">Trạng thái</th>
              <th className="px-4 py-2 text-right font-medium">Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {(data?.models ?? []).map((m) => (
              <tr key={m.id} className={m.active ? '' : 'opacity-50'}>
                <td className="px-4 py-2 font-medium">{m.name}</td>
                <td className="px-4 py-2">{m.category ? CATEGORY_LABELS[m.category] ?? m.category : '—'}</td>
                <td className="px-4 py-2 text-right">{formatVND(m.basePrice)}</td>
                <td className="px-4 py-2 text-center">{m.sortOrder}</td>
                <td className="px-4 py-2 text-center">
                  {m.active ? (
                    <span className="rounded bg-green-100 px-2 py-0.5 text-xs text-green-700">Đang hiện</span>
                  ) : (
                    <span className="rounded bg-gray-100 px-2 py-0.5 text-xs text-gray-500">Đã ẩn</span>
                  )}
                </td>
                <td className="px-4 py-2 text-right space-x-2">
                  <Button size="sm" variant="outline" onClick={() => openEdit(m)}>
                    Sửa
                  </Button>
                  <Button
                    size="sm"
                    variant={m.active ? 'secondary' : 'default'}
                    onClick={() => toggleMut.mutate(m.id)}
                    disabled={toggleMut.isPending}
                  >
                    {m.active ? 'Ẩn' : 'Hiện'}
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{editingId ? 'Sửa dòng xe' : 'Thêm dòng xe'}</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <Label>Tên dòng xe</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} required />
            </div>
            <div>
              <Label>Danh mục</Label>
              <select
                className="w-full rounded-md border px-3 py-2 text-sm"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
              >
                <option value="scooter">Xe ga</option>
                <option value="motorbike">Xe số / côn</option>
              </select>
            </div>
            <div>
              <Label>Giá cơ bản (VNĐ)</Label>
              <Input
                type="number"
                value={basePrice}
                onChange={(e) => setBasePrice(e.target.value)}
                placeholder="VD: 32500000"
              />
            </div>
            <div>
              <Label>Thứ tự hiển thị</Label>
              <Input
                type="number"
                value={sortOrder}
                onChange={(e) => setSortOrder(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={closeDialog}>
                Hủy
              </Button>
              <Button type="submit" disabled={isPending}>
                {editingId ? 'Lưu' : 'Thêm'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
```

- [ ] **Step 2: Verify types compile**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS (or minor issues to fix — Dialog may need import check)

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/pages/VehicleModelsAdminPage.tsx
git commit -m "feat(web): add vehicle models admin page"
```

---

### Task 8: Register route and sidebar nav item

**Files:**
- Modify: `apps/web/src/router.tsx:1-127`
- Modify: `apps/web/src/components/layout/Sidebar.tsx:6-23`

- [ ] **Step 1: Add route in router.tsx**

In `apps/web/src/router.tsx`:

1. Add import at top (after line 18):
```typescript
import { VehicleModelsAdminPage } from '@/pages/VehicleModelsAdminPage';
```

2. Add route definition (after `settingsRoute` around line 97):
```typescript
const vehicleModelsAdminRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/admin/vehicle-models',
  component: VehicleModelsAdminPage,
});
```

3. Add to `appRoute.addChildren([...])` array (after `settingsRoute` in the children array around line 116):
```typescript
vehicleModelsAdminRoute,
```

- [ ] **Step 2: Add sidebar nav item**

In `apps/web/src/components/layout/Sidebar.tsx`:

1. Add `Car` to lucide-react imports (line 2):
```typescript
import { Home, List, Trophy, HeartPulse, MessageCircle, Users, Building2, Settings, BookOpen, Car } from 'lucide-react';
```

2. Add `/admin/vehicle-models` to the `NavItem` `to` union type (line 7):
```typescript
to: '/' | '/leads' | '/follow-up' | '/leaderboard' | '/bind-telegram' | '/admin/users' | '/admin/branches' | '/admin/vehicle-models' | '/admin/settings' | '/guide';
```

3. Add nav entry to `NAV` array (after the "Cơ sở" entry, before "Cài đặt", around line 21):
```typescript
{ to: '/admin/vehicle-models', label: 'Dòng xe', icon: Car, roles: ['super_admin', 'admin'] },
```

- [ ] **Step 3: Verify types compile and dev server works**

Run: `pnpm --filter @crm/web typecheck`
Expected: PASS

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/router.tsx apps/web/src/components/layout/Sidebar.tsx
git commit -m "feat(web): register vehicle models route and sidebar nav"
```

---

### Task 9: Manual smoke test

- [ ] **Step 1: Start dev servers**

Run: `pnpm dev`

- [ ] **Step 2: Verify in browser**

1. Login as admin (ceo/ChangeMe123 → change password if first time)
2. Check sidebar shows "Dòng xe" menu item
3. Navigate to `/admin/vehicle-models`
4. Verify table shows seeded vehicle models
5. Click "Thêm dòng xe" — fill form and create
6. Edit an existing model
7. Toggle active on/off — check row styling changes
8. Login as sale user — confirm "Dòng xe" is NOT in sidebar

- [ ] **Step 3: Final commit if any fixes needed**

```bash
git add -A
git commit -m "fix(web): smoke test fixes for vehicle models admin"
```
