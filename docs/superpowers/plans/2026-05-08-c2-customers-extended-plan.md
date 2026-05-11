# C2 — Khách hàng mở rộng Plan

> No commits.

**Spec:** [docs/superpowers/specs/2026-05-08-c2-customers-extended-design.md](../specs/2026-05-08-c2-customers-extended-design.md)

**Pattern reference:** orders & tasks modules. Customers module is currently bare (only `/by-phone`); we'll extend it.

---

## Tasks

### TC2-1: Schema + migration 0012
- ALTER customers in schema.ts: dob (int nullable), address (text nullable), email (text nullable), segment (text not null default 'normal').
- Add `customerDocuments` and `customerMaintenance` tables to schema.ts.
- Re-export new types from packages/db/src/index.ts.
- `pnpm db:generate` → 0012_*.sql. Verify generated SQL has correct ALTERs + new tables. Drizzle should produce them.
- `pnpm db:migrate:local`. Verify typecheck.

### TC2-2: Shared schemas
Create `packages/shared/src/schemas/customer-extended.ts` (or extend existing `customer.ts`):
- `CUSTOMER_SEGMENTS = ['normal','vip']` + schema.
- `updateCustomerInputSchema` (full, dob, address, email, segment, area, notes — partial).
- `DOC_TYPES = ['cmnd','contract','other']` + schema.
- `createDocumentInputSchema = z.object({ type, url (z.string().url()), note: z.string().max(500).nullable().optional })`.
- `createMaintenanceInputSchema = z.object({ scheduledAt: z.number().int().positive, km: z.number().int().nonnegative.nullable.optional, notes: z.string().max(1000).nullable.optional })`.
- `updateMaintenanceInputSchema` partial.
- Re-export.

### TC2-3: Backend extension
Extend `apps/api/src/modules/customers/`:
- repo.ts: add list with filters + joined leads/orders count, getById, update, plus full document CRUD + maintenance CRUD methods. Plus cron helpers `selectDueMaintenance(now)`, `markMaintenanceTaskGenerated(id, now)`.
- access.ts (NEW): listScope (sale=via leads.assignedSaleId, admin=branch via leads, super_admin/marketing=all). assertCanView/Mutate based on whether actor has any lead pointing at the customer (sale) or the customer has a lead in actor's branch (admin).
- service.ts: list/get (with joined leads+orders+docs+maintenance for detail), update, document CRUD, maintenance CRUD, complete, generateMaintenanceTasksService for cron.
- routes.ts: new endpoints per spec. Use a `customerSubRoutes` sub-router for `/:id/documents` and `/:id/maintenance` for cohesion.

For cron service: query system user once per call (super_admin first by createdAt). If no super_admin → log warn and skip. Insert tasks via `tasks` repo (`createTasksRepo(db)`).

### TC2-4: Cron wiring
In `apps/api/src/scheduled.ts`, `*/5 * * * *` branch (after task cron sweep):
- Import generateMaintenanceTasksService + createCustomersRepo.
- Call with deps {customersRepo, tasksRepo, db}.
- Append count to log.

### TC2-5: Tests
`apps/api/src/modules/customers/__tests__/`:
- `customers-extended.test.ts` (4-5 tests): PATCH updates new fields, segment validation reject 'gold', RBAC sale own (via lead), admin branch.
- `documents.test.ts` (3 tests): create, list, delete.
- `maintenance.test.ts` (4 tests): create, update only-when-not-completed, complete sets completedAt, delete only when not completed.
- `maintenance-cron.test.ts` (3 tests): generates task for due maintenance with assigned lead; idempotent (second run no-op); skips when lead has no assignedSale.

### TC2-6: FE
- `apps/web/src/hooks/useCustomers.ts`: query (list, get with sub-resources), mutations (update, doc add/delete, maintenance CRUD + complete).
- `apps/web/src/pages/CustomersListPage.tsx` (rename file/replace whatever exists or create new): list + filters + search.
- `apps/web/src/pages/CustomerDetailPage.tsx`: tabs Tổng quan / Lead / Đơn hàng / Tài liệu / Bảo dưỡng. Tabs use simple state (no router param tab).
- Wire routes `/customers` and `/customers/:id` in router.tsx.
- Sidebar: ensure "Khách hàng" main entry exists or add it (icon `Users`), all roles.

### TC2-7: Verify
- `pnpm typecheck`
- `pnpm --filter @crm/api test` — was 305, expect ~320+.
- `pnpm --filter @crm/web build`.

---

## Done criteria
- 1 migration (alter + 2 new tables).
- Customer list/detail/update + 6 sub-resource endpoints.
- Cron auto-generates maintenance task.
- FE list + detail with tabs.
- Tests pass; no commits.
