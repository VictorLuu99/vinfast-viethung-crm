# Mandatory Sale Assignment Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Bắt buộc mọi lead phải được gán Sale ngay khi tạo (qua web form, bulk import, Telegram bot) và cung cấp UI cho admin/marketing/super_admin gán Sale cho lead cũ chưa gán.

**Architecture:** Enforce 3 tầng — service backend (`createLeadService`, `bulkImportLeads`) ném `BadRequestError` / record error, UI ở 3 entry-point bắt chọn trước submit, schema chung không đổi (sale role không gửi `assignToSaleId`, backend tự gán).

**Tech Stack:** Hono + D1 + Drizzle + Vitest (Miniflare) + React + TanStack Query + Vitest jsdom + Playwright

**Spec:** [docs/superpowers/specs/2026-04-20-mandatory-sale-assignment-design.md](../specs/2026-04-20-mandatory-sale-assignment-design.md)

---

## Tasks

### Task 1: Backend — `createLeadService` reject null `assignToSaleId`

**Files:**
- Test: `apps/api/src/__tests__/integration/leads.test.ts`
- Modify: `apps/api/src/modules/leads/service.ts:65`

- [ ] **Step 1: Add failing test**

Add to [apps/api/src/__tests__/integration/leads.test.ts](../../apps/api/src/__tests__/integration/leads.test.ts) inside the existing `describe('POST /api/v1/leads', ...)`:

```ts
it('rejects when admin/marketing creates lead without assignToSaleId', async () => {
  const { app, env, seeds } = await setupTestApp();
  const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      phone: '0912345670',
      fullName: 'X',
      sourceId: 'fb_ads',
      // no assignToSaleId
    }),
  });
  expect(res.status).toBe(400);
  const body = (await res.json()) as { error: string };
  expect(body.error).toContain('Sale');
});

it('still allows merge-flow but requires assignToSaleId', async () => {
  const { app, env, seeds } = await setupTestApp();
  const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      phone: '0985880986', // existing seeded customer
      fullName: 'Nguyễn Huy Cường',
      sourceId: 'fb_ads',
      mergeIntoCustomerId: seeds.customerIds[0],
      // no assignToSaleId — must still 400
    }),
  });
  expect(res.status).toBe(400);
});
```

- [ ] **Step 2: Verify tests fail**

Run: `pnpm --filter @crm/api test --run leads.test.ts`
Expected: 2 new tests fail (status 201 instead of 400).

- [ ] **Step 3: Implement guard**

`BadRequestError` already imported at top of `service.ts`. In [apps/api/src/modules/leads/service.ts](../../apps/api/src/modules/leads/service.ts), find this block (~line 53-59):

```ts
  let assignToSaleId: string | null = input.assignToSaleId ?? null;
  let inputBranchId: string | null = input.branchId ?? null;
  if (actor.role === 'sale') {
    assignToSaleId = actor.id;
    inputBranchId = actor.branchId;
  }
```

Right AFTER it (before the validate-assigned-sale block), insert:

```ts
  if (!assignToSaleId) {
    throw new BadRequestError('Lead phải được gán cho một Sale');
  }
```

- [ ] **Step 4: Verify tests pass**

Run: `pnpm --filter @crm/api test --run leads.test.ts`
Expected: All tests in file pass (including new 2). Also re-run other lead tests to confirm sale-self-assign still works.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/leads/service.ts apps/api/src/__tests__/integration/leads.test.ts
git commit -m "feat(api): require assignToSaleId for non-sale lead creation"
```

---

### Task 2: Backend — `bulkImportLeads` row-level error for missing sale

**Files:**
- Test: `apps/api/src/__tests__/integration/leads.test.ts` (or new `bulk.test.ts` if existing one is full — check first)
- Modify: `apps/api/src/modules/leads/bulk.ts:60-69`

- [ ] **Step 1: Locate existing bulk-import test**

Run: `Grep "bulk-import\|bulkImport" apps/api/src/__tests__`
If a `bulk.test.ts` exists, add to it. Else add a new `describe('POST /api/v1/leads/bulk-import', ...)` block in `leads.test.ts`.

- [ ] **Step 2: Add failing test**

```ts
it('skips rows missing assignToSaleId with row-level error (admin caller)', async () => {
  const { app, env, seeds } = await setupTestApp();
  const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/leads/bulk-import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      rows: [
        { phone: '0911000001', fullName: 'Row1', sourceId: 'fb_ads', assignToSaleId: seeds.saleCs1A.id },
        { phone: '0911000002', fullName: 'Row2', sourceId: 'fb_ads' /* no sale */ },
        { phone: '0911000003', fullName: 'Row3', sourceId: 'fb_ads', assignToSaleId: seeds.saleCs1A.id },
      ],
    }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as {
    created: number;
    skipped: number;
    errors: Array<{ row: number; error: string }>;
  };
  expect(body.created).toBe(2);
  expect(body.skipped).toBe(1);
  expect(body.errors).toHaveLength(1);
  expect(body.errors[0]!.row).toBe(2);
  expect(body.errors[0]!.error).toContain('Sale');
});

it('sale role bulk-import still works (auto-assigns to self)', async () => {
  const { app, env, seeds } = await setupTestApp();
  const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads/bulk-import', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      rows: [{ phone: '0911000010', fullName: 'X', sourceId: 'fb_ads' }],
    }),
  });
  expect(res.status).toBe(200);
  const body = (await res.json()) as { created: number };
  expect(body.created).toBe(1);
});
```

- [ ] **Step 3: Verify tests fail**

Run: `pnpm --filter @crm/api test --run leads.test.ts` (or `bulk.test.ts`)
Expected: First test fails — created=3, skipped=0.

- [ ] **Step 4: Implement guard in `bulkImportLeads`**

In [apps/api/src/modules/leads/bulk.ts](../../apps/api/src/modules/leads/bulk.ts), find lines ~57-69 (the assignment block). Right AFTER:

```ts
      let assignToSaleId = row.assignToSaleId ?? null;
      let branchId: string | null = null;
      if (actor.role === 'sale') {
        assignToSaleId = actor.id;
        branchId = actor.branchId;
      } else if (assignToSaleId) {
        const sale = await db.query.users.findFirst({ where: eq(users.id, assignToSaleId) });
        branchId = sale?.branchId ?? null;
      }
```

Insert:

```ts
      if (!assignToSaleId) {
        result.errors.push({ row: i + 1, phone, error: 'Thiếu Sale phụ trách' });
        result.skipped++;
        continue;
      }
```

Note: `phone` variable is the normalized phone, already in scope at this point.

- [ ] **Step 5: Verify tests pass**

Run: `pnpm --filter @crm/api test --run leads.test.ts`
Expected: New tests pass.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/leads/bulk.ts apps/api/src/__tests__/integration/leads.test.ts
git commit -m "feat(api): bulk-import skips rows missing assignToSaleId for non-sale caller"
```

---

### Task 3: Backend — `unassigned` filter on `GET /leads`

**Files:**
- Modify: `packages/shared/src/schemas/lead.ts:67-77`
- Modify: `apps/api/src/modules/leads/repo.ts:26-40, 87-99`
- Modify: `apps/api/src/modules/leads/service.ts:434-450`
- Test: `apps/api/src/__tests__/integration/leads.test.ts`

- [ ] **Step 1: Add failing test**

Inside `describe('GET /api/v1/leads', ...)` (or create a new block):

```ts
it('?unassigned=1 returns only leads with assignedSaleId IS NULL', async () => {
  const { app, env, seeds } = await setupTestApp();
  // Create one assigned lead
  await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      phone: '0922000001',
      fullName: 'Assigned',
      sourceId: 'fb_ads',
      assignToSaleId: seeds.saleCs1A.id,
    }),
  });
  // Insert a legacy unassigned lead directly via DB (bypasses the new guard).
  // Add `import { createDb } from '../../lib/db.js'`, `import { newId } from '@crm/shared/utils/ulid'`,
  // and `import { leads } from '@crm/db'` at top of test file if not already imported.
  const db = createDb(env.DB);
  await db.insert(leads).values({
    id: newId(),
    customerId: seeds.customerIds[0]!,
    branchId: null,
    assignedSaleId: null,
    sourceId: 'fb_ads',
    status: 'uncontacted',
    priority: 'warm',
    receivedAt: Date.now(),
    assignedAt: null,
    acceptedAt: null,
    lastStatusAt: Date.now(),
    saleNote: null,
    adminNote: null,
    closedAt: null,
    createdBy: seeds.marketing.id,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  });

  const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads?unassigned=1');
  expect(res.status).toBe(200);
  const body = (await res.json()) as { leads: Array<{ lead: { assignedSaleId: string | null } }> };
  expect(body.leads.length).toBeGreaterThan(0);
  for (const item of body.leads) {
    expect(item.lead.assignedSaleId).toBeNull();
  }
});
```

(Adjust the customer reference if `seeds.customerCuong` doesn't exist — use `seeds.customerExisting` or look up by phone via repo.)

- [ ] **Step 2: Verify test fails**

Run: `pnpm --filter @crm/api test --run leads.test.ts`
Expected: Either Zod parse error (`unassigned` not in schema), or returned leads include assigned ones.

- [ ] **Step 3: Extend schema**

In [packages/shared/src/schemas/lead.ts:67-77](../../packages/shared/src/schemas/lead.ts#L67-L77):

```ts
export const listLeadsQuerySchema = paginationSchema.extend({
  status: leadStatusSchema.optional(),
  priority: prioritySchema.optional(),
  branchId: idSchema.optional(),
  saleId: idSchema.optional(),
  unassigned: z.coerce.boolean().optional(),
  sourceId: idSchema.optional(),
  q: z.string().max(100).optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
  sort: z.enum(['newest', 'oldest', 'stale']).default('newest'),
});
```

- [ ] **Step 4: Extend repo filter**

In [apps/api/src/modules/leads/repo.ts](../../apps/api/src/modules/leads/repo.ts):

Add to `ListLeadsFilters` interface (line 26-40):

```ts
  unassigned?: boolean;
```

In the `list()` method, change the saleId block (~line 95-99):

```ts
      if (filters.forceSaleId) {
        clauses.push(eq(leads.assignedSaleId, filters.forceSaleId));
      } else if (filters.unassigned) {
        clauses.push(sql`${leads.assignedSaleId} IS NULL`);
      } else if (filters.saleId) {
        clauses.push(eq(leads.assignedSaleId, filters.saleId));
      }
```

Note: `sql` is already imported from `drizzle-orm` at top of file.

- [ ] **Step 5: Pass through service**

In [apps/api/src/modules/leads/service.ts:434-450](../../apps/api/src/modules/leads/service.ts#L434-L450):

```ts
export async function listLeadsService(deps: LeadsServiceDeps, actor: AuthedUser, query: ListLeadsQuery) {
  const forceSaleId = actor.role === 'sale' ? actor.id : undefined;
  return deps.leadsRepo.list({
    status: query.status,
    priority: query.priority,
    branchId: query.branchId,
    saleId: query.saleId,
    unassigned: query.unassigned,
    sourceId: query.sourceId,
    q: query.q,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    sort: query.sort,
    page: query.page,
    pageSize: query.pageSize,
    forceSaleId,
  });
}
```

- [ ] **Step 6: Verify tests pass**

Run: `pnpm --filter @crm/api test --run leads.test.ts && pnpm typecheck`
Expected: All tests pass, no TS errors.

- [ ] **Step 7: Commit**

```bash
git add packages/shared/src/schemas/lead.ts apps/api/src/modules/leads/repo.ts apps/api/src/modules/leads/service.ts apps/api/src/__tests__/integration/leads.test.ts
git commit -m "feat(api): unassigned filter on GET /leads"
```

---

### Task 4: Telegram bot — guards for empty sale list + missing assignToSaleId

**Files:**
- Modify: `apps/api/src/modules/telegram/handlers/newLead.ts:208-230, 481-491`
- Test: existing `apps/api/src/modules/telegram/__tests__/newLead.test.ts` (read first to see structure)

- [ ] **Step 1: Inspect existing test structure**

Run: `Read apps/api/src/modules/telegram/__tests__/newLead.test.ts` (entire file).
Goal: understand seed setup so we can add a test where DB has no active sales.

- [ ] **Step 2: Add failing test for "no active sales" path**

Add inside the existing describe block (mirror style of existing tests):

```ts
it('promptAssign clears session and sends error when no active sales exist', async () => {
  // Setup: deactivate all sales in DB before triggering step 6 → 7
  // ... follow existing test pattern, send `nl.vdone` callback
  // Assert: sendTelegramMessage called with text containing "Không có Sale active"
  // Assert: session was cleared (sessionRepo.get returns null)
});
```

If existing test infrastructure makes this hard to set up, mark this test with `it.todo(...)` and only add the production guard. Note in the commit.

- [ ] **Step 3: Implement empty-sale guard in `promptAssign`**

In [apps/api/src/modules/telegram/handlers/newLead.ts:208-230](../../apps/api/src/modules/telegram/handlers/newLead.ts#L208-L230), after the `sales.push(...all)` fallback line ~219, add:

```ts
  if (sales.length === 0) {
    const sessionRepo = createSessionRepo(db);
    await sessionRepo.clear(chatId);
    await sendTelegramMessage(
      chatId,
      '❌ Không có Sale active nào trong hệ thống. Liên hệ admin để thêm Sale trước khi tạo lead.',
      env.TELEGRAM_BOT_TOKEN,
    );
    return;
  }
```

(Needs to import or reuse the `createSessionRepo` already imported at top of file — confirm.)

- [ ] **Step 4: Defense-in-depth guard at confirm step**

In the `nl.confirm` block (~line 482-491), change the missing-fields condition:

```ts
    if (!i.phone || !i.fullName || !i.sourceId || !i.priority || !i.assignToSaleId) {
      await sendTelegramMessage(
        chatId,
        'Thiếu thông tin (chưa chọn Sale?). Bắt đầu lại từ /menu.',
        env.TELEGRAM_BOT_TOKEN,
      );
      await sessionRepo.clear(chatId);
      return;
    }
```

- [ ] **Step 5: Run tests**

Run: `pnpm --filter @crm/api test --run telegram`
Expected: existing tests pass; new test passes (or `.todo` skipped).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/telegram/handlers/newLead.ts apps/api/src/modules/telegram/__tests__/newLead.test.ts
git commit -m "feat(telegram): guard newLead when no active sales + require assignToSaleId at confirm"
```

---

### Task 5: Web — `CreateLeadDialog` require sale + branch-scope

**Files:**
- Modify: `apps/web/src/components/leads/CreateLeadDialog.tsx`
- Test: `apps/web/src/components/leads/CreateLeadDialog.test.tsx` (NEW; check existing test patterns first via `Glob "apps/web/src/**/*.test.tsx"`)

- [ ] **Step 1: Inspect web test patterns**

Run: `Glob "apps/web/src/**/*.test.tsx"` and `Read` one of them (e.g. `LoginPage.test.tsx`) to understand setup (vitest + jsdom + React Testing Library + mock api).

- [ ] **Step 2: Write failing test**

Create `apps/web/src/components/leads/CreateLeadDialog.test.tsx` with at minimum:

```tsx
// Test 1: marketing user — Sale select rendered, NO "Chưa gán" option, default = first sale by load
// Test 2: marketing user — submit without selecting sale (clear value programmatically) shows error, mutation NOT called
// Test 3: admin user — Sale options filtered to actor.branchId only
```

Mock `useAuth` (returning `{ user: { role: 'marketing'/'admin', branchId: 'cs1' } }`), mock `useSalesWithLoad` to return mixed branch sales, mock `useCreateLead` to return a spy mutate.

- [ ] **Step 3: Verify tests fail**

Run: `pnpm --filter @crm/web test --run CreateLeadDialog`
Expected: tests fail because option "Chưa gán" still exists; admin scope not applied.

- [ ] **Step 4: Modify component**

In [apps/web/src/components/leads/CreateLeadDialog.tsx](../../apps/web/src/components/leads/CreateLeadDialog.tsx):

a) Add helper near top of component:

```tsx
const visibleSales = (sales.data?.sales ?? [])
  .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
  .sort((a, b) => a.activeLeadCount - b.activeLeadCount);
```

b) Auto-default `assignToSaleId` after sales loaded:

```tsx
useEffect(() => {
  if (!isSale && !assignToSaleId && visibleSales.length > 0) {
    setAssignToSaleId(visibleSales[0]!.id);
  }
}, [isSale, assignToSaleId, visibleSales]);
```

c) Replace the select (lines 148-167):

```tsx
{!isSale && (
  <div>
    <Label htmlFor="sale">Sale phụ trách *</Label>
    <select
      id="sale"
      required
      className="w-full rounded-md border px-3 py-2 text-sm"
      value={assignToSaleId}
      onChange={(e) => setAssignToSaleId(e.target.value)}
    >
      {visibleSales.length === 0 && (
        <option value="">— Chưa có Sale active —</option>
      )}
      {visibleSales.map((s) => (
        <option key={s.id} value={s.id}>
          {s.displayName} (đang chăm {s.activeLeadCount})
        </option>
      ))}
    </select>
  </div>
)}
```

d) Submit guard in `onSubmit` (before `await create.mutateAsync(...)`):

```tsx
if (!isSale && !assignToSaleId) {
  setError('Vui lòng chọn Sale phụ trách');
  return;
}
```

e) Disable submit button if no sale options available:

```tsx
<Button type="submit" className="w-full" disabled={create.isPending || (!isSale && visibleSales.length === 0)}>
```

- [ ] **Step 5: Verify tests pass**

Run: `pnpm --filter @crm/web test --run CreateLeadDialog && pnpm typecheck`
Expected: tests pass.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/leads/CreateLeadDialog.tsx apps/web/src/components/leads/CreateLeadDialog.test.tsx
git commit -m "feat(web): require Sale on CreateLeadDialog + branch-scope for admin"
```

---

### Task 6: Web — `ImportLeadsDialog` per-row sale select

**Files:**
- Modify: `apps/web/src/components/leads/ImportLeadsDialog.tsx`
- Test: `apps/web/src/components/leads/ImportLeadsDialog.test.tsx` (NEW)

- [ ] **Step 1: Write failing test**

Create test that:
1. Mocks `useAuth({ role: 'marketing', branchId: null })`, `useSalesWithLoad` returning 2 sales.
2. Provides a fake parsed-rows scenario by calling the parse function or stubbing state via test-only prop (alternative: mount the component, inject test rows via a test seam — simpler: just test that when rows exist, an "Import" button is disabled while a row sale is empty).
3. Asserts: per-row Sale `<select>` rendered; clearing one row's sale disables Import button.

If component refactor needed for testability (e.g. extract `RowSaleSelect`), include it.

- [ ] **Step 2: Verify test fails**

Run: `pnpm --filter @crm/web test --run ImportLeadsDialog`

- [ ] **Step 3: Refactor component**

In [apps/web/src/components/leads/ImportLeadsDialog.tsx](../../apps/web/src/components/leads/ImportLeadsDialog.tsx):

a) Replace `defaultSaleId` state with per-row state:

```tsx
const [rowSaleIds, setRowSaleIds] = useState<Record<number, string>>({});
const [bulkSaleId, setBulkSaleId] = useState<string>('');

const visibleSales = (sales.data?.sales ?? [])
  .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
  .sort((a, b) => a.activeLeadCount - b.activeLeadCount);
```

b) Auto-fill `rowSaleIds` when rows or sales change. Depend on stable primitives (not the recomputed `visibleSales` array) to avoid effect over-firing — same pattern fixed in Task 5:

```tsx
const defaultSaleId = visibleSales[0]?.id;
useEffect(() => {
  if (isSale || rows.length === 0 || !defaultSaleId) return;
  setRowSaleIds((prev) => {
    const next = { ...prev };
    rows.forEach((_, i) => {
      if (!next[i]) next[i] = defaultSaleId;
    });
    return next;
  });
}, [rows, defaultSaleId, isSale]);
```

c) Replace "Gán Sale mặc định cho tất cả" select behavior — when picked, fill all rows:

```tsx
<select
  className="..."
  value={bulkSaleId}
  onChange={(e) => {
    const id = e.target.value;
    setBulkSaleId(id);
    if (id) {
      setRowSaleIds(Object.fromEntries(rows.map((_, i) => [i, id])));
    }
  }}
>
  <option value="">— Chọn để fill xuống tất cả —</option>
  {visibleSales.map((s) => (
    <option key={s.id} value={s.id}>{s.displayName} (đang chăm {s.activeLeadCount})</option>
  ))}
</select>
```

d) Add a "Sale" column in preview table — replace the table rendering:

In `<thead>`, add `<th className="px-2 py-1">Sale</th>` between "Ưu tiên" and "Lỗi".

In `<tbody>`, in each row (replace the row that exists at lines 232-239), insert a Sale cell BEFORE the error cell:

```tsx
<td className="px-2 py-1">
  {!isSale ? (
    <select
      className="rounded border px-1 py-0.5 text-xs"
      value={rowSaleIds[i] ?? ''}
      onChange={(e) => setRowSaleIds({ ...rowSaleIds, [i]: e.target.value })}
    >
      <option value="">—</option>
      {visibleSales.map((s) => (
        <option key={s.id} value={s.id}>{s.displayName}</option>
      ))}
    </select>
  ) : '—'}
</td>
<td className="px-2 py-1 text-red-600">
  {r._error ?? (!isSale && !rowSaleIds[i] ? 'Thiếu Sale' : '')}
</td>
```

e) Update `doImport` payload (line ~128-139):

```tsx
const payload = rows
  .filter((r, i) => !r._error && (isSale || !!rowSaleIds[i]))
  .map((r, i) => ({
    phone: r.phone,
    fullName: r.fullName,
    area: r.area,
    sourceId: r.sourceId,
    priority: r.priority,
    adminNote: r.adminNote,
    saleNote: r.saleNote,
    assignToSaleId: isSale ? null : rowSaleIds[i] ?? null,
  }));
```

f) Validation guard before submit:

```tsx
const missingSale = !isSale && rows.some((r, i) => !r._error && !rowSaleIds[i]);
if (missingSale) {
  setError('Có dòng chưa chọn Sale phụ trách. Vui lòng chọn cho từng dòng.');
  return;
}
```

g) Disable Import button when missing or no sales available:

```tsx
<Button onClick={doImport} disabled={importing || validCount === 0 || (!isSale && visibleSales.length === 0)} className="w-full">
```

h) `reset()` — also clear `rowSaleIds` and `bulkSaleId`.

- [ ] **Step 4: Verify tests pass**

Run: `pnpm --filter @crm/web test --run ImportLeadsDialog && pnpm typecheck`

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/leads/ImportLeadsDialog.tsx apps/web/src/components/leads/ImportLeadsDialog.test.tsx
git commit -m "feat(web): per-row Sale assignment on ImportLeadsDialog"
```

---

### Task 7: Web — `LeadDetailDrawer` assign Sale UI

**Files:**
- Modify: `apps/web/src/components/leads/LeadDetailDrawer.tsx`
- Test: `apps/web/src/components/leads/LeadDetailDrawer.test.tsx` (NEW or extend if exists)

- [ ] **Step 1: Read current LeadDetailDrawer**

Run: `Read apps/web/src/components/leads/LeadDetailDrawer.tsx` (full file).
Identify where lead summary is shown — that's where we'll insert the assign section.

- [ ] **Step 2: Write failing test**

Test:
1. lead.assignedSaleId === null + role=marketing → render banner "Chưa có Sale phụ trách" + button "Gán Sale".
2. Click "Gán Sale" → shows select + "Xác nhận" button.
3. Select sale + click confirm → `useAssignLead.mutate` called with the saleId.
4. Sale role → no banner shown.
5. Admin user — sale options filtered to own branch.

- [ ] **Step 3: Verify test fails**

Run: `pnpm --filter @crm/web test --run LeadDetailDrawer`

- [ ] **Step 4: Implement**

Add at the top of `LeadDetailDrawer.tsx` imports:

```tsx
import { useAssignLead } from '@/hooks/useLeads';
import { useSalesWithLoad } from '@/hooks/useSales';
import { useState } from 'react';
```

Inside the component, near top:

```tsx
const canAssign = user?.role === 'super_admin' || user?.role === 'marketing' ||
  (user?.role === 'admin' && data?.lead?.branchId === user.branchId);
// Verify useAssignLead at apps/web/src/hooks/useLeads.ts:73-79 — URL is built inside mutationFn,
// so passing '' is safe (mutateAsync only fires after data loads via the canAssign guard below).
const assignMutation = useAssignLead(data?.lead?.id ?? '');
const sales = useSalesWithLoad();
const [assignOpen, setAssignOpen] = useState(false);
const [pickedSale, setPickedSale] = useState('');

const visibleSales = (sales.data?.sales ?? [])
  .filter((s) => user?.role !== 'admin' || s.branchId === user.branchId)
  .sort((a, b) => a.activeLeadCount - b.activeLeadCount);
```

In the JSX, at the appropriate spot (top of lead summary, before activity timeline):

```tsx
{canAssign && data?.lead && (
  data.lead.assignedSaleId === null ? (
    <div className="rounded-md border border-yellow-300 bg-yellow-50 p-3">
      <p className="text-sm text-yellow-900">⚠ Lead này chưa có Sale phụ trách</p>
      {!assignOpen ? (
        <Button size="sm" className="mt-2" onClick={() => setAssignOpen(true)}>Gán Sale</Button>
      ) : (
        <div className="mt-2 flex gap-2">
          <select
            className="rounded border px-2 py-1 text-sm"
            value={pickedSale}
            onChange={(e) => setPickedSale(e.target.value)}
          >
            <option value="">— Chọn Sale —</option>
            {visibleSales.map((s) => (
              <option key={s.id} value={s.id}>{s.displayName} (đang chăm {s.activeLeadCount})</option>
            ))}
          </select>
          <Button
            size="sm"
            disabled={!pickedSale || assignMutation.isPending}
            onClick={async () => {
              await assignMutation.mutateAsync(pickedSale);
              setAssignOpen(false);
              setPickedSale('');
            }}
          >Xác nhận</Button>
        </div>
      )}
    </div>
  ) : (
    <div className="text-xs text-muted-foreground">
      Sale: <strong>{/* existing display */}</strong>
      <button className="ml-2 underline" onClick={() => setAssignOpen(true)}>Gán lại</button>
      {assignOpen && (/* same select+confirm UI as above */)}
    </div>
  )
)}
```

(If "Gán lại" gets too duplicative, extract a small inline helper component.)

- [ ] **Step 5: Verify tests pass**

Run: `pnpm --filter @crm/web test --run LeadDetailDrawer && pnpm typecheck`

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/components/leads/LeadDetailDrawer.tsx apps/web/src/components/leads/LeadDetailDrawer.test.tsx
git commit -m "feat(web): assign Sale UI for unassigned leads"
```

---

### Task 8: Web — `LeadFilters` + `LeadsPage` "Chưa gán" filter

**Files:**
- Modify: `apps/web/src/components/leads/LeadFilters.tsx`
- Modify: `apps/web/src/pages/LeadsPage.tsx` (the page that owns filter state — verify with Read)
- Modify: `apps/web/src/hooks/useLeads.ts` (if needed for query param plumbing)

- [ ] **Step 1: Read LeadFilters and LeadsPage**

Run: `Read apps/web/src/components/leads/LeadFilters.tsx` and `Read apps/web/src/pages/LeadsPage.tsx`.
Goal: see how filters are state-managed and passed into `useLeadsList`.

- [ ] **Step 2: Add a "Chưa gán" toggle/option**

Add to LeadFilters:
- A separate checkbox or a new option in the existing Sale select labelled "Chưa gán" with sentinel value `__unassigned__`.
- Translate in parent (LeadsPage): when value === `__unassigned__` → pass `unassigned=1` to API and clear `saleId`.

In LeadsPage filter state, add:

```tsx
const params = {
  ...filters,
  ...(filters.saleId === '__unassigned__'
    ? { unassigned: '1', saleId: undefined }
    : {}),
};
```

(Adjust to match actual filter shape.)

- [ ] **Step 3: Manual smoke**

Run dev server (`pnpm dev`), open `/leads`, pick "Chưa gán" — verify network call has `?unassigned=1` and the list filters.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/leads/LeadFilters.tsx apps/web/src/pages/LeadsPage.tsx
git commit -m "feat(web): 'Chưa gán' filter on leads list"
```

---

### Task 9: E2E smoke

**Files:**
- Modify: `e2e/tests/login-to-close-purchase.spec.ts` (or new spec)

- [ ] **Step 1: Read existing e2e to find lead-creation step**

Run: `Read e2e/tests/login-to-close-purchase.spec.ts`. Find where it logs in as marketing and creates a lead. Verify the test currently picks a sale; if not, update it.

- [ ] **Step 2: Add assertion**

After opening "Thêm lead mới":
- Assert label "Sale phụ trách *" exists.
- Assert select has NO `<option value="">` (no "Chưa gán" option).
- Submit without sale → expect form rejects (browser native required validation).

- [ ] **Step 3: Run e2e**

Run: `pnpm --filter @crm/e2e test`
Expected: green.

- [ ] **Step 4: Commit**

```bash
git add e2e/tests/login-to-close-purchase.spec.ts
git commit -m "test(e2e): assert Sale required on create lead form"
```

---

### Task 10: Final verification

- [ ] **Step 1: Full test suite**

Run: `pnpm test`
Expected: all green.

- [ ] **Step 2: Lint + typecheck**

Run: `pnpm lint && pnpm typecheck`
Expected: no errors.

- [ ] **Step 3: Manual smoke**

Run: `pnpm dev`. Try as marketing:
- Create lead form: dropdown Sale required, no "Chưa gán" option.
- Bulk import: each row has Sale select with default; clear one → Import disabled.
- Lead detail (legacy unassigned): banner appears, can assign.
- Filter "Chưa gán" works.

- [ ] **Step 4: Final commit**

If any docs need updating (e.g., guide page), commit.

```bash
# (optional) update guide
git commit -m "chore: bump assignment requirement docs"
```
