# Vehicle Model Management (Quản lý Dòng xe)

## Summary

Add CRUD management for vehicle models so Admin/SuperAdmin can add, edit, and toggle visibility of vehicle models from a dedicated page in the web app. No hard delete — models linked to leads/purchases are preserved.

## Current State

- `vehicle_models` table exists with columns: `id`, `name`, `category`, `basePrice`, `active`, `sortOrder`
- Single read-only endpoint: `GET /vehicle-models` returns all models
- Frontend uses `useVehicleModels()` hook in `ClosePurchaseDialog` and lead creation
- 10 models seeded (VinFast scooters and motorbikes)

## Design

### API Endpoints (apps/api/src/modules/catalog)

Expand the existing catalog module. All mutating endpoints require `super_admin` or `admin` role.

| Method | Path | Auth | Description |
|--------|------|------|-------------|
| `GET` | `/vehicle-models` | any authenticated | List models. Returns all by default (preserves existing behavior). Query `?active=true` to filter active-only |
| `POST` | `/vehicle-models` | admin, super_admin | Create a new vehicle model |
| `PATCH` | `/vehicle-models/:id` | admin, super_admin | Partial update of model fields |
| `PATCH` | `/vehicle-models/:id/toggle-active` | admin, super_admin | Toggle `active` flag |

#### Module Structure

Add `repo.ts` and `service.ts` to the catalog module, following the branches module pattern. Use `requireRole('super_admin', 'admin')` middleware directly in routes (no separate `access.ts` — the access logic is simple enough).

- **`repo.ts`**: DB queries — list (with optional active filter), getById, insert, update, toggleActive
- **`service.ts`**: Business logic — validate uniqueness of name, delegate to repo
- **`routes.ts`**: Expand existing routes file with new endpoints, using `requireRole` middleware

Note: Catalog routes are mounted at `/api/v1` in `app.ts`, so endpoints resolve to `/api/v1/vehicle-models`.

New vehicle model IDs use ULIDs (via `newId()` from `@crm/shared`), consistent with the rest of the codebase. Existing seed data uses slug IDs which remain valid.

### Shared Schemas (packages/shared)

Add `src/schemas/vehicle-model.ts`:

```typescript
export const createVehicleModelSchema = z.object({
  name: z.string().min(1).max(100),
  category: z.enum(['scooter', 'motorbike']).nullable().optional(),
  basePrice: z.number().int().nonnegative().nullable().optional(),
  sortOrder: z.number().int().nonnegative().default(0),
});

export const updateVehicleModelSchema = createVehicleModelSchema.partial();
```

Export from `packages/shared/src/index.ts`.

### Database

No migration needed. Existing `vehicle_models` table has all required columns.

### Web Frontend (apps/web)

#### Sidebar

Add "Dong xe" nav item in `apps/web/src/components/layout/Sidebar.tsx`:
- Add path to the `NavItem['to']` union type
- Add entry to `navItems` array with `roles: ['super_admin', 'admin']`

#### Route: `/admin/vehicle-models`

New page component at `apps/web/src/pages/VehicleModelsAdminPage.tsx`. Register route in `apps/web/src/router.tsx` using `createRoute` with `getParentRoute: () => appRoute` and path `/admin/vehicle-models`, following the existing `/admin/users` and `/admin/branches` pattern.

**Page layout:**
- Header with title "Quan ly dong xe" and "Them dong xe" button
- Table columns: Ten (name), Danh muc (category), Gia co ban (basePrice formatted as VND), Thu tu (sortOrder), Trang thai (active badge), Actions (edit button, toggle button)
- Inactive models shown with muted styling and "Da an" badge
- Admin sees all models (active + inactive)

#### Dialog: Add/Edit Vehicle Model

Shared dialog component for both create and edit:
- Fields: name (text input), category (select: scooter/motorbike), basePrice (number input), sortOrder (number input)
- Edit mode pre-fills current values
- Uses shared Zod schemas for client-side validation

#### Query Invalidation

After any mutation (create/update/toggle), invalidate `['vehicle-models']` query key so all consumers (including ClosePurchaseDialog) get fresh data.

### Access Control

- **API**: `requireRole('super_admin', 'admin')` middleware on mutation routes
- **Web**: Route guard on `/admin/vehicle-models` page, sidebar item hidden for non-admin roles
- **GET endpoint**: Available to all authenticated users; `?active=true` filter available to anyone

## Out of Scope

- Hard delete of vehicle models
- Drag-and-drop reordering
- Image/photo upload for models
- Bulk operations
