# C1 — Tasks Implementation Plan

> No commits — leave changes uncommitted.

**Goal:** Tasks module với type/status/dueAt + reminder notification 1h trước + cron mark overdue. FE TasksPage.

**Spec:** [docs/superpowers/specs/2026-05-08-c1-tasks-design.md](../specs/2026-05-08-c1-tasks-design.md)

**Pattern reference:** quotes/orders structure. Notifications enqueue: `apps/api/src/modules/notifications/repo.ts:createNotificationsRepo` + `insert(InsertNotification)`.

---

## Tasks

### TC1-1: Schema + migration 0011
- Add `tasks` table to `packages/db/src/schema.ts` per spec (after orders block). FK to users/leads/orders/customers/branches.
- Re-export `tasks`, `TaskRow`, `TaskInsert` in `packages/db/src/index.ts`.
- `pnpm db:generate` → `0011_*.sql`.
- `pnpm db:migrate:local`.
- Verify typecheck.

### TC1-2: Shared schemas
Create `packages/shared/src/schemas/task.ts`:
- `TASK_TYPES = ['call','test_drive','delivery','follow_up','other']`, `taskTypeSchema`, `TaskType`.
- `TASK_STATUSES = ['pending','done','overdue','cancelled']`, `taskStatusSchema`, `TaskStatus`.
- `createTaskInputSchema = z.object({ type, title (1-200), description (0-2000).nullable.optional, dueAt (positive int), assignedTo: z.string().optional, relatedLeadId: z.string().nullable.optional, relatedOrderId: z.string().nullable.optional, relatedCustomerId: z.string().nullable.optional })`.
- `updateTaskInputSchema` partial subset.
- `taskListFilterSchema = z.enum(['today','overdue','upcoming','all'])`.
- `canTransitionTask(from, to)` helper.
- Re-export.

### TC1-3: Backend module
Create `apps/api/src/modules/tasks/{access,repo,service,routes}.ts` + `__tests__/`. Mount `/api/v1/tasks` in app.ts.

- **access.ts**: listScope (sale=assignedTo own, admin=branch own, super_admin/marketing=all). assertCanView/Mutate. Marketing read-only.
- **repo.ts**: list with filter logic (today/overdue/upcoming/all + base filters), get, create, update, delete, complete, cancel. Plus cron helpers: `markOverdueTasks(now)` returns count, `selectDueReminders(now)` returns rows with assignee.telegramChatId joined, `markNotified(ids[], now)`.
- **service.ts**: CRUD wrappers + status transitions + cron entry points `markOverdueTasksService`, `enqueueTaskRemindersService(deps, env)` — uses notifications repo `insert()` for each due task.
- **routes.ts**: 7 endpoints per spec. Use requireRole filter for write but allow all roles to read.

### TC1-4: Cron wiring
In `apps/api/src/scheduled.ts`, in `*/5 * * * *` branch (after dispatchPendingNotifications):
- Import `enqueueTaskRemindersService`, `markOverdueTasksService`, `createTasksRepo`.
- Order: enqueueRemindersFirst, then markOverdue (per spec).
- Append counts to log JSON.

### TC1-5: Tests
`apps/api/src/modules/tasks/__tests__/`:
- `crud.test.ts` (5-7): sale creates auto-self assigned, admin creates assigning to other user in branch, sale cannot assign to other; list with filter=today/overdue/upcoming; RBAC sale own only; update only pending/overdue; delete only pending.
- `transitions.test.ts` (3-4): pending→done sets doneAt; pending→cancelled sets cancelledAt; done→done reject; non-creator non-admin cannot transition.
- `cron.test.ts` (3): markOverdue updates only pending with dueAt<now; enqueueReminders inserts notification rows + sets notifiedAt; users without telegramChatId still get notifiedAt set (no notification row); already-notified tasks skipped.

### TC1-6: FE — hook + page
- `apps/web/src/hooks/useTasks.ts`: `useTasks(filters)`, `useTask(id)`, `useCreateTask`, `useUpdateTask`, `useCompleteTask`, `useCancelTask`, `useDeleteTask`.
- `apps/web/src/pages/TasksPage.tsx`: filter chip row (Hôm nay/Quá hạn/Sắp tới/Tất cả) + secondary filters (type, status, assignee for admin+); table; status badge colors; action buttons per status; create/edit dialog with datetime-local picker, type select, lead+order autocomplete (optional).
- Wire route `/tasks` in router.tsx.
- Sidebar entry "Hoạt động" main group, icon `CheckSquare`, all roles.

### TC1-7: Final verification
- `pnpm typecheck`
- `pnpm --filter @crm/api test` — was 284, expect ~295+.
- `pnpm --filter @crm/web build`.

---

## Done criteria
- 1 new table + indexes (migration 0011).
- 7 API endpoints + cron sweep (overdue mark + reminders).
- FE TasksPage with filters + dialogs.
- Tests pass; no commits.
