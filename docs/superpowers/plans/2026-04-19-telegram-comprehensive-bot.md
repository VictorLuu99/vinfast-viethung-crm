# Telegram Comprehensive Bot Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Mở rộng bot Telegram từ 1-chiều (noti) thành giao diện tương tác đầy đủ, cho phép Sale thực hiện mọi thao tác hàng ngày và Marketing tạo lead mới qua bot.

**Architecture:** Webhook Cloudflare Worker tiếp nhận update → router dispatch command/callback → handler gọi existing service layer (không duplicate business logic). Multi-step flows dùng D1 session table với TTL 30 phút. Inline keyboard là UX chủ đạo, command shortcut là phụ trợ.

**Tech Stack:** Hono API, Drizzle ORM, D1, Cloudflare Workers, Telegram Bot API, Zod, Miniflare + Vitest tests.

**Spec:** `docs/superpowers/specs/2026-04-19-telegram-comprehensive-bot-design.md`

**Conventions (đọc trước khi bắt đầu):**
- Vietnamese UI, HTML parse mode.
- All IDs = ULID.
- Timestamps = ms-epoch integers.
- Services are source of truth — handlers chỉ build AuthedUser + gọi service.
- Integration test pattern: `setupTestApp()` + `authedFetch()` hoặc `app.fetch` thô cho webhook (không auth).
- Commit frequently; one logical change per commit.

---

## Phase 0 findings (authoritative — overrides spec text where they differ)

Completed 2026-04-19. Every subsequent task MUST use these actual shapes; the spec's invented status names and guessed signatures were wrong.

### AuthedUser (from `apps/api/src/env.ts`)

```ts
{ id: string; username: string; role: 'super_admin'|'admin'|'marketing'|'sale'; branchId: string|null; mustChangePassword: boolean }
```

⚠ **`displayName` NOT in AuthedUser.** Task 8 (auth.ts) must either:
- Option A: fetch full user record and include `displayName` in the returned object (extend AuthedUser shape for Telegram consumer only)
- Option B: handlers that need `displayName` (e.g., `/menu` greeting, leaderboard `🎯 bạn` marker) call `usersRepo.getById(user.id)` themselves

Pick **Option A**: extend auth.ts's return type to `AuthedUser & { displayName: string }` — cleaner, avoids N+1. Document the extended shape in Task 8.

### CloudflareBindings (from `apps/api/src/env.ts`)

Already has `DB`, `ENVIRONMENT`, `JWT_SECRET`, `TELEGRAM_BOT_TOKEN`, `APP_URL`. Task 11 must **add `TELEGRAM_WEBHOOK_SECRET: string`**.

### Error codes (from `apps/api/src/lib/errors.ts`)

`AppError` subclasses — `.code` string values:
- `BadRequestError` → `'bad_request'` (400)
- `UnauthorizedError` → `'unauthorized'` (401)
- `ForbiddenError` → `'forbidden'` (403)
- `NotFoundError` → `'not_found'` (404)
- `ConflictError` → `'conflict'` (409)

Task 15 `safeCall` must map these exactly.

### leadsRepo.list (from `apps/api/src/modules/leads/repo.ts`)

```ts
Params: { status?: string; priority?: string; branchId?: string; saleId?: string; sourceId?: string; q?: string; dateFrom?: number; dateTo?: number; sort: 'newest'|'oldest'|'stale'; page: number; pageSize: number; forceSaleId?: string }
Returns: { rows: Array<{ lead: LeadRow; customer: CustomerRow }>; total: number }
```

⚠ **`status` is a SINGLE string, not array.** Tab `active` must either:
- Fetch without status filter and filter client-side (simple but loads more rows), OR
- Add `listByStatusesForSale({ saleId, statuses, page, pageSize, sort })` to the repo

Use the **repo-method approach** — cleaner, keeps pagination accurate. Add this in Task 13 Step 4 (now mandatory, not conditional).

⚠ **Rows are `{ lead, customer }` objects, not flattened.** Handler code in Task 13 must use `row.lead.id`, `row.customer.fullName`, `row.customer.phone` etc.

⚠ **`sort` keys** = `'newest' | 'oldest' | 'stale'` — NOT `'priority_lastStatus'`. For `/mylead`, use `'newest'` (by `lastStatusAt desc`). Priority sorting (hot first) can be layered in the new `listByStatusesForSale` method: `ORDER BY CASE priority WHEN 'hot' THEN 0 WHEN 'warm' THEN 1 ELSE 2 END, lastStatusAt DESC`.

### leadsRepo.getLeadDetail return shape

```ts
{ lead: LeadRow; customer: CustomerRow; vehicleModelIds: string[]; purchase?: LeadPurchaseRow; activities: Array<{ id, userId, userDisplayName, type, fromValue, toValue, content, createdAt }> }
```

⚠ **`vehicleModelIds` is string[], NOT resolved names.** Task 14 handler must load `vehicleModels` by IDs to display names. Use `catalogRepo.getVehicleModels()` or `vehicleModels` table lookup.

⚠ Field name is `vehicleModelIds`, NOT `.vehicles`. Update handler code accordingly.

### createLeadService input

```ts
{ phone: string; fullName: string; area?: string|null; sourceId: string; priority: 'hot'|'warm'|'cold'; adminNote?: string|null; assignToSaleId?: string|null; vehicleModelIds?: string[]; mergeIntoCustomerId?: string }
```
⚠ `sourceId` is **required** (not optional). Task 23 step 4 (Source) cannot be skipped.

### closePurchaseService input

```ts
{ vehicleModelId: string; salePrice: number; paymentMethod: string; invoiceNumber?: string|null; color?: string|null; purchasedAt?: number }
```
✓ All fields match spec §6.6 expectations.

### customersRepo

- `findByPhone(phone): Promise<CustomerRow|undefined>` ✓ exists
- `listLeadsForCustomer(customerId): Promise<LeadRow[]>` — **unordered**. Task 20 handler must sort by `createdAt DESC` and take first 3.

### LEAD_STATUSES (actual, from `packages/shared/src/enums.ts`)

```
['uncontacted', 'new', 'no_answer', 'considering', 'visited', 'closing', 'installment', 'deposit', 'waiting_stock', 'purchased', 'lost']
```

⚠ **The spec's status names were INVENTED.** Ignore spec §6.3 status-button list. Use real names:

| status | Vietnamese label | Emoji |
|---|---|---|
| `uncontacted` | Chưa liên hệ | ⚪ |
| `new` | Đã tiếp nhận | 🆕 |
| `no_answer` | Không bắt máy | 📵 |
| `considering` | Đang cân nhắc | 🤔 |
| `visited` | Đã ghé showroom | 🏪 |
| `closing` | Đang chốt | 🤝 |
| `installment` | Trả góp | 💳 |
| `deposit` | Đặt cọc | 💰 |
| `waiting_stock` | Chờ xe | 🚚 |
| `purchased` | Đã chốt | ✅ |
| `lost` | Đã mất | ❌ |

**Tab mapping (corrected):**
- `need` (🔥 Cần làm) = `['uncontacted']`
- `active` (⏳ Đang xử lý) = `['new', 'no_answer', 'considering', 'visited', 'closing', 'installment', 'deposit', 'waiting_stock']`
- `done` (✅ Đã chốt) = `['purchased', 'lost']`

**`STATUS_FLOW` in `keyboards.ts` (Task 10) — use these, not spec §6.3:**

```ts
const STATUS_FLOW = [
  { key: 'no_answer', label: '📵 Không bắt máy' },
  { key: 'considering', label: '🤔 Đang cân nhắc' },
  { key: 'visited', label: '🏪 Đã ghé showroom' },
  { key: 'closing', label: '🤝 Đang chốt' },
  { key: 'installment', label: '💳 Trả góp' },
  { key: 'deposit', label: '💰 Đặt cọc' },
  { key: 'waiting_stock', label: '🚚 Chờ xe' },
];
```

9 statuses total (incl. `new` which is post-accept state; purchase + lost are special-cased). The keyboard builder may need >= 5 rows of 2 buttons each — layout accordingly.

### notificationsRepo.insert current param shape

```ts
{ type: string; targetChatId: string; targetUserId?: string|null; relatedLeadId?: string|null; payload: string; targetThreadId?: number|null; scheduledAt?: number }
```

⚠ **No `replyMarkup` field yet** — Task 24 adds it via migration + type update.

### dispatchPendingNotifications (current behavior)

Calls `sendTelegramMessage(targetChatId, payload, botToken, targetThreadId)` — positional 4th arg for thread. Task 3 already made this backward-compatible; Task 24 will switch callers to the options form to pass `replyMarkup`.

### ROLES

`['super_admin', 'admin', 'marketing', 'sale']` ✓ as expected.

---

## Phase 0 — Pre-flight inspection

### Task 0: Read existing APIs before coding

Before touching handlers (Tasks 8, 13-23), inspect these exact signatures and note them down. The plan below references them with placeholders — fix the placeholders with the actual shape before writing code in each dependent task.

- [ ] **Step 1: Read `apps/api/src/env.ts` — `AuthedUser` type**

Note the exact shape (id, role, branchId, displayName, username, plus anything else). Task 8's returned object must match.

- [ ] **Step 2: Read `apps/api/src/lib/errors.ts` — error codes**

Look for `AppError` subclasses' `.code` field values (e.g., `not_found`, `bad_request`, `conflict`, `forbidden`). Task 15's `safeCall` error mapping must use the real codes.

- [ ] **Step 3: Read `apps/api/src/modules/leads/repo.ts` — `list()` signature**

Note: supported `sort` values, whether rows include `customerName`/`customerPhone`, whether `forceSaleId` exists and how `status` param works (single string vs array). If `list()` doesn't support multi-status filter, plan is to add `listByStatusesForSale` in Task 13 Step 4.

- [ ] **Step 4: Read `apps/api/src/modules/leads/service.ts` — `getLeadDetailService` return shape**

Note field names: is it `detail.lead`, `detail.customer`, `detail.vehicles`, or different? Task 14 must use the real names.

- [ ] **Step 5: Read `apps/api/src/modules/leads/service.ts` — `createLeadService`, `closePurchaseService` input shapes**

Note the exact Zod-derived input types: does `closePurchaseService` accept `invoiceNumber`? Does `createLeadService` take `assignToSaleId`? Task 18 and Task 23 must match.

- [ ] **Step 6: Read `apps/api/src/modules/customers/repo.ts`**

Check if `findByPhone(phone)` exists; if not, Task 20 adds it. Check `listLeadsForCustomer` signature.

- [ ] **Step 7: Record findings in a scratch note**

Write a short reference doc (can be deleted after execution) in `/tmp/telegram-bot-plan-notes.md`:

```
AuthedUser: { id, role, branchId, ... }
Error codes: AppError.code = 'not_found' | 'bad_request' | ...
leadsRepo.list({ status, sort, forceSaleId, page, pageSize }) → { rows, total }
  - rows include: id, customerName, customerPhone, priority, status, ...
  - sort keys: ...
getLeadDetailService → { lead, customer, vehicles, activities }
closePurchaseService input: { vehicleModelId, color, salePrice, paymentMethod, invoiceNumber, purchasedAt? }
...
```

No commit needed for this task — it's a reading exercise only.

---

## Phase 1 — DB foundation & schema changes

### Task 1: Add `telegram_sessions` schema + unique index on `users.telegramChatId`

**Files:**
- Modify: `packages/db/src/schema.ts`
- Modify: `packages/db/src/index.ts`

- [ ] **Step 1: Add telegramSessions table to schema**

Append to `packages/db/src/schema.ts`:

```ts
export const telegramSessions = sqliteTable(
  'telegram_sessions',
  {
    chatId: text('chat_id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id),
    stateKey: text('state_key').notNull(),
    stateData: text('state_data').notNull(),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxExpires: index('idx_tg_sessions_expires').on(t.expiresAt),
  }),
);
```

- [ ] **Step 2: Add unique partial index on users.telegramChatId**

Import `uniqueIndex` and `sql` at top of `schema.ts` (check existing imports; add what's missing). Modify the `users` table definition's index object:

```ts
import { sqliteTable, text, integer, primaryKey, index, uniqueIndex } from 'drizzle-orm/sqlite-core';
import { sql } from 'drizzle-orm';

// ...
(t) => ({
  idxRole: index('idx_users_role').on(t.role),
  idxBranch: index('idx_users_branch').on(t.branchId),
  uniqTgChat: uniqueIndex('uniq_users_telegram_chat_id')
    .on(t.telegramChatId)
    .where(sql`${t.telegramChatId} IS NOT NULL`),
}),
```

- [ ] **Step 3: Export table + types from package index**

Modify `packages/db/src/index.ts`:
- Add `telegramSessions` to the re-export list (line 5-16).
- Add import line for `telegramSessions as telegramSessionsTable` (line 18-24).
- Add type exports after existing ones:

```ts
export type TelegramSessionRow = typeof telegramSessionsTable.$inferSelect;
export type TelegramSessionInsert = typeof telegramSessionsTable.$inferInsert;
```

- [ ] **Step 4: Generate migration**

Run: `pnpm db:generate`
Expected: New SQL file `packages/db/src/migrations/0003_<name>.sql` created with CREATE TABLE + unique index statements.

- [ ] **Step 5: Open the generated migration, verify correctness**

Inspect the SQL — it should contain:
```sql
CREATE TABLE `telegram_sessions` (...);
CREATE INDEX `idx_tg_sessions_expires` ON ...;
CREATE UNIQUE INDEX `uniq_users_telegram_chat_id` ON `users` (`telegram_chat_id`) WHERE `telegram_chat_id` IS NOT NULL;
```
If anything is wrong, delete the migration and re-run after fixing schema.

- [ ] **Step 6: Apply to local D1**

Run: `pnpm db:migrate:local`
Expected: Migration applied without errors.

- [ ] **Step 7: Typecheck**

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add packages/db/src/schema.ts packages/db/src/index.ts packages/db/src/migrations/
git commit -m "feat(db): add telegram_sessions table and unique index on users.telegramChatId"
```

---

### Task 2: Add `getByTelegramChatId` to users repo

**Files:**
- Modify: `apps/api/src/modules/users/repo.ts`
- Create: `apps/api/src/__tests__/integration/users-telegram-lookup.test.ts`

- [ ] **Step 1: Write failing test**

Create `apps/api/src/__tests__/integration/users-telegram-lookup.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createUsersRepo } from '../../modules/users/repo.js';
import { createDb } from '../../lib/db.js';

describe('usersRepo.getByTelegramChatId', () => {
  it('returns user when chatId matches', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createUsersRepo(db);

    // Bind a chatId to the seeded sale
    await repo.update(seeds.saleCs1A.id, { telegramChatId: '99887766' });

    const user = await repo.getByTelegramChatId('99887766');
    expect(user?.id).toBe(seeds.saleCs1A.id);
  });

  it('returns undefined when chatId not bound', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createUsersRepo(db);

    const user = await repo.getByTelegramChatId('00000000');
    expect(user).toBeUndefined();
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm --filter @crm/api test -- users-telegram-lookup`
Expected: FAIL with `getByTelegramChatId is not a function`.

- [ ] **Step 3: Implement method**

Add to `apps/api/src/modules/users/repo.ts` inside the returned object:

```ts
async getByTelegramChatId(chatId: string): Promise<UserRow | undefined> {
  return db.query.users.findFirst({ where: eq(users.telegramChatId, chatId) });
},
```

- [ ] **Step 4: Run test to verify pass**

Run: `pnpm --filter @crm/api test -- users-telegram-lookup`
Expected: PASS (2 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/users/repo.ts apps/api/src/__tests__/integration/users-telegram-lookup.test.ts
git commit -m "feat(users): add getByTelegramChatId repo method"
```

---

## Phase 2 — Shared package infrastructure

### Task 3: Extend `@crm/telegram` client to support inline keyboards

**Files:**
- Modify: `packages/telegram/src/client.ts`
- Modify: `packages/telegram/src/client.test.ts`

- [ ] **Step 1: Write failing test**

Add to `packages/telegram/src/client.test.ts` (keep existing tests intact):

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sendTelegramMessage } from './client.js';

describe('sendTelegramMessage with inline keyboard', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); });

  it('includes reply_markup when keyboard provided', async () => {
    (globalThis.fetch as any).mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );

    const keyboard = {
      inline_keyboard: [[{ text: '✅ OK', callback_data: 'ok' }]],
    };
    await sendTelegramMessage('123', 'hi', 'token', { replyMarkup: keyboard });

    const call = (globalThis.fetch as any).mock.calls[0];
    const body = JSON.parse(call[1].body);
    expect(body.reply_markup).toEqual(keyboard);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm --filter @crm/telegram test`
Expected: FAIL (signature mismatch — 4th arg is messageThreadId, not options object).

- [ ] **Step 3: Refactor `sendTelegramMessage` signature**

Replace `packages/telegram/src/client.ts` body:

```ts
export interface TelegramInlineKeyboard {
  inline_keyboard: Array<Array<{ text: string; callback_data?: string; url?: string }>>;
}

export interface SendOptions {
  messageThreadId?: number | null;
  replyMarkup?: TelegramInlineKeyboard;
}

export interface TelegramResult {
  ok: boolean;
  error?: string;
}

export async function sendTelegramMessage(
  chatId: string,
  text: string,
  botToken: string,
  optionsOrThreadId?: SendOptions | number | null,
): Promise<TelegramResult> {
  // Backward compat: allow passing messageThreadId directly
  const options: SendOptions =
    optionsOrThreadId == null || typeof optionsOrThreadId === 'number'
      ? { messageThreadId: optionsOrThreadId as number | null | undefined }
      : optionsOrThreadId;

  try {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const payload: Record<string, unknown> = {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
    };
    if (options.messageThreadId != null) {
      payload.message_thread_id = options.messageThreadId;
    }
    if (options.replyMarkup) {
      payload.reply_markup = options.replyMarkup;
    }
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const resBody = (await res.json()) as { ok: boolean; description?: string };
    if (!resBody.ok) {
      return { ok: false, error: resBody.description ?? 'Unknown Telegram error' };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' };
  }
}
```

- [ ] **Step 4: Run all tests (verify backward compat)**

Run: `pnpm --filter @crm/telegram test`
Expected: PASS (all tests including existing ones).

- [ ] **Step 5: Typecheck across workspace (verify callsites still compile)**

Run: `pnpm typecheck`
Expected: PASS — all existing callers of `sendTelegramMessage(..., threadId)` still work.

- [ ] **Step 6: Commit**

```bash
git add packages/telegram/src/client.ts packages/telegram/src/client.test.ts
git commit -m "feat(telegram): support inline_keyboard in sendTelegramMessage"
```

---

### Task 4: Add `answerCallbackQuery` helper to client

Telegram requires bots to call `answerCallbackQuery` within ~15s of receiving a callback_query to stop the "loading" spinner on buttons.

**Files:**
- Modify: `packages/telegram/src/client.ts`
- Modify: `packages/telegram/src/client.test.ts`
- Modify: `packages/telegram/src/index.ts`

- [ ] **Step 1: Add failing test**

Append to `packages/telegram/src/client.test.ts`:

```ts
describe('answerCallbackQuery', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn()); });

  it('POSTs to answerCallbackQuery with callback_query_id', async () => {
    (globalThis.fetch as any).mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    await answerCallbackQuery('cbq_123', 'tok', 'Đã nhận');
    const [url, init] = (globalThis.fetch as any).mock.calls[0];
    expect(url).toContain('/bot tok/answerCallbackQuery'.replace(' ', ''));
    const body = JSON.parse(init.body);
    expect(body.callback_query_id).toBe('cbq_123');
    expect(body.text).toBe('Đã nhận');
  });
});
```

Import line at top of test file:
```ts
import { sendTelegramMessage, answerCallbackQuery } from './client.js';
```

- [ ] **Step 2: Add failing implementation**

Append to `packages/telegram/src/client.ts`:

```ts
export async function answerCallbackQuery(
  callbackQueryId: string,
  botToken: string,
  text?: string,
): Promise<TelegramResult> {
  try {
    const url = `https://api.telegram.org/bot${botToken}/answerCallbackQuery`;
    const payload: Record<string, unknown> = { callback_query_id: callbackQueryId };
    if (text) payload.text = text;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const resBody = (await res.json()) as { ok: boolean; description?: string };
    if (!resBody.ok) return { ok: false, error: resBody.description ?? 'Unknown error' };
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' };
  }
}
```

Update `packages/telegram/src/index.ts` to re-export:
```ts
export { sendTelegramMessage, answerCallbackQuery, type TelegramResult, type TelegramInlineKeyboard, type SendOptions } from './client.js';
```

- [ ] **Step 3: Run tests**

Run: `pnpm --filter @crm/telegram test`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add packages/telegram/src/
git commit -m "feat(telegram): add answerCallbackQuery helper"
```

---

### Task 5: Add Vietnamese formatting helpers + interactive message templates

**Files:**
- Modify: `packages/telegram/src/templates.ts`

- [ ] **Step 1: Add price/phone helpers + new templates**

Append to `packages/telegram/src/templates.ts`:

```ts
// ---- formatting helpers (new) ----

export function formatVND(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(amount) + 'đ';
}

export function formatRelativeTime(ms: number): string {
  const diff = Date.now() - ms;
  const hours = Math.floor(diff / 3_600_000);
  if (hours < 1) return 'vừa xong';
  if (hours < 24) return `${hours}h trước`;
  const days = Math.floor(hours / 24);
  return `${days} ngày trước`;
}

// ---- new reusable lead detail block (fuller than existing leadBlock) ----

export interface FullLeadInfo extends LeadInfo {
  status: string;
  saleNote: string | null;
  lastStatusAt: number;
}

const STATUS_LABEL: Record<string, string> = {
  uncontacted: '⚪ Chưa liên hệ',
  new: '🆕 Mới tiếp nhận',
  contacted: '📞 Đã liên hệ',
  test_drive: '🏎 Đã lái thử',
  negotiation: '🤝 Đàm phán',
  deposited: '💰 Đặt cọc',
  purchased: '✅ Đã chốt',
  lost: '❌ Đã mất',
};

export function formatLeadDetail(info: FullLeadInfo): string {
  const lines = [
    `👤 <b>${info.customerName}</b>`,
    `📱 ${info.customerPhone}`,
  ];
  if (info.customerArea) lines.push(`📍 ${info.customerArea}`);
  if (info.vehicleNames.length > 0) lines.push(`🏍 ${info.vehicleNames.join(', ')}`);
  lines.push(
    `${PRIORITY_EMOJI[info.priority] ?? '🟡'} ${PRIORITY_LABEL[info.priority] ?? info.priority} | ${STATUS_LABEL[info.status] ?? info.status}`,
  );
  if (info.sourceId) lines.push(`🏷 Nguồn: ${info.sourceId}`);
  if (info.saleNote) lines.push(`💬 Ghi chú: ${info.saleNote}`);
  lines.push(`⏰ Update cuối: ${formatRelativeTime(info.lastStatusAt)}`);
  return lines.join('\n');
}

// ---- lightweight group noti (DM vs group differ) ----

export function formatLeadAssignedGroup(sale: SaleInfo, lead: LeadInfo): string {
  return `🔔 Lead mới: ${lead.customerName} (${lead.customerPhone}) → Sale: <b>${sale.displayName}</b>`;
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm --filter @crm/telegram typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add packages/telegram/src/templates.ts
git commit -m "feat(telegram): add formatLeadDetail, formatVND, formatRelativeTime, formatLeadAssignedGroup"
```

---

## Phase 3 — Bot core: session, auth, router, keyboards

### Task 6: Create `telegram_sessions` repo + service

**Files:**
- Create: `apps/api/src/modules/telegram/session.ts`
- Create: `apps/api/src/modules/telegram/__tests__/session.test.ts`

- [ ] **Step 1: Write failing tests**

Create `apps/api/src/modules/telegram/__tests__/session.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createSessionRepo, SESSION_TTL_MS } from '../session.js';

describe('telegramSessions', () => {
  it('upserts and reads active session', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createSessionRepo(db);
    await repo.upsert('12345', seeds.saleCs1A.id, 'create_lead', { step: 1 });
    const s = await repo.get('12345');
    expect(s?.stateKey).toBe('create_lead');
    expect(s?.stateData.step).toBe(1);
  });

  it('returns null for expired session (lazy)', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createSessionRepo(db);
    // Manually insert expired
    await repo.upsert('12345', seeds.saleCs1A.id, 'create_lead', { step: 1 });
    await repo.touchExpiry('12345', Date.now() - 1000);
    const s = await repo.get('12345');
    expect(s).toBeNull();
  });

  it('clear() removes session', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createSessionRepo(db);
    await repo.upsert('12345', seeds.saleCs1A.id, 'add_note:X', {});
    await repo.clear('12345');
    const s = await repo.get('12345');
    expect(s).toBeNull();
  });

  it('cleanupExpired() deletes rows past expiresAt', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createSessionRepo(db);
    await repo.upsert('a', seeds.saleCs1A.id, 'x', {});
    await repo.upsert('b', seeds.saleCs1A.id, 'x', {});
    await repo.touchExpiry('a', Date.now() - 1000);
    const deleted = await repo.cleanupExpired();
    expect(deleted).toBe(1);
    expect(await repo.get('b')).not.toBeNull();
  });

  it('SESSION_TTL_MS is 30 minutes', () => {
    expect(SESSION_TTL_MS).toBe(30 * 60 * 1000);
  });
});
```

- [ ] **Step 2: Run test to verify failure**

Run: `pnpm --filter @crm/api test -- telegram.*session`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement session repo**

Create `apps/api/src/modules/telegram/session.ts`:

```ts
import { eq, lt, sql } from 'drizzle-orm';
import { telegramSessions, type TelegramSessionRow } from '@crm/db';
import type { AppDb } from '../../lib/db.js';

export const SESSION_TTL_MS = 30 * 60 * 1000;

export interface Session<T = Record<string, unknown>> {
  chatId: string;
  userId: string;
  stateKey: string;
  stateData: T;
  expiresAt: number;
}

export function createSessionRepo(db: AppDb) {
  return {
    async get<T = Record<string, unknown>>(chatId: string): Promise<Session<T> | null> {
      const row = await db.query.telegramSessions.findFirst({
        where: eq(telegramSessions.chatId, chatId),
      });
      if (!row) return null;
      if (row.expiresAt < Date.now()) {
        // Lazy cleanup
        await db.delete(telegramSessions).where(eq(telegramSessions.chatId, chatId));
        return null;
      }
      return {
        chatId: row.chatId,
        userId: row.userId,
        stateKey: row.stateKey,
        stateData: JSON.parse(row.stateData) as T,
        expiresAt: row.expiresAt,
      };
    },

    async upsert<T = Record<string, unknown>>(
      chatId: string,
      userId: string,
      stateKey: string,
      stateData: T,
    ): Promise<void> {
      const now = Date.now();
      const expiresAt = now + SESSION_TTL_MS;
      const json = JSON.stringify(stateData);
      await db
        .insert(telegramSessions)
        .values({
          chatId, userId, stateKey, stateData: json,
          expiresAt, createdAt: now, updatedAt: now,
        })
        .onConflictDoUpdate({
          target: telegramSessions.chatId,
          set: { userId, stateKey, stateData: json, expiresAt, updatedAt: now },
        });
    },

    async clear(chatId: string): Promise<void> {
      await db.delete(telegramSessions).where(eq(telegramSessions.chatId, chatId));
    },

    async cleanupExpired(): Promise<number> {
      const now = Date.now();
      const res = await db
        .delete(telegramSessions)
        .where(lt(telegramSessions.expiresAt, now))
        .returning({ id: telegramSessions.chatId });
      return res.length;
    },

    // test-only helper to force expiry
    async touchExpiry(chatId: string, expiresAt: number): Promise<void> {
      await db.update(telegramSessions).set({ expiresAt }).where(eq(telegramSessions.chatId, chatId));
    },
  };
}

export type SessionRepo = ReturnType<typeof createSessionRepo>;
```

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @crm/api test -- telegram.*session`
Expected: PASS (5 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/telegram/session.ts apps/api/src/modules/telegram/__tests__/
git commit -m "feat(telegram): add telegram_sessions repo with TTL and cleanup"
```

---

### Task 7: Wire session cleanup into the 5-min dispatcher cron

**Files:**
- Modify: `apps/api/src/scheduled.ts`

- [ ] **Step 1: Add cleanup call after notification dispatch**

Modify `apps/api/src/scheduled.ts`. At the top, add import:

```ts
import { createSessionRepo } from './modules/telegram/session.js';
```

Inside the `case '*/5 * * * *':` block, after the existing dispatch call:

```ts
case '*/5 * * * *': {
  const repo = createNotificationsRepo(db);
  const r = await dispatchPendingNotifications({ repo, botToken: env.TELEGRAM_BOT_TOKEN });
  const sessionRepo = createSessionRepo(db);
  const cleaned = await sessionRepo.cleanupExpired();
  console.log(JSON.stringify({ cron: 'dispatch', sent: r.sent, failed: r.failed, sessionsCleaned: cleaned }));
  break;
}
```

- [ ] **Step 2: Typecheck**

Run: `pnpm typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/scheduled.ts
git commit -m "feat(telegram): piggy-back expired session cleanup on dispatch cron"
```

---

### Task 8: Implement `auth.ts` — chatId → AuthedUser resolver

**Files:**
- Create: `apps/api/src/modules/telegram/auth.ts`
- Create: `apps/api/src/modules/telegram/__tests__/auth.test.ts`

- [ ] **Step 1: Write failing test**

Create `apps/api/src/modules/telegram/__tests__/auth.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';
import { resolveTelegramUser } from '../auth.js';

describe('resolveTelegramUser', () => {
  it('returns AuthedUser for bound active user', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createUsersRepo(db);
    await repo.update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const user = await resolveTelegramUser(db, '111');
    expect(user).not.toBeNull();
    expect(user?.id).toBe(seeds.saleCs1A.id);
    expect(user?.role).toBe('sale');
  });

  it('returns null for unknown chatId', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const user = await resolveTelegramUser(db, 'doesnotexist');
    expect(user).toBeNull();
  });

  it('returns null for inactive user', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createUsersRepo(db);
    await repo.update(seeds.saleCs1A.id, { telegramChatId: '222', active: false });

    const user = await resolveTelegramUser(db, '222');
    expect(user).toBeNull();
  });
});
```

- [ ] **Step 2: Run to verify failure**

Run: `pnpm --filter @crm/api test -- telegram.*auth`
Expected: FAIL.

- [ ] **Step 3: Implement resolver**

Create `apps/api/src/modules/telegram/auth.ts`:

```ts
import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';
import { createUsersRepo } from '../users/repo.js';

export async function resolveTelegramUser(
  db: AppDb,
  chatId: string,
): Promise<AuthedUser | null> {
  const repo = createUsersRepo(db);
  const user = await repo.getByTelegramChatId(chatId);
  if (!user || !user.active) return null;
  return {
    id: user.id,
    role: user.role as AuthedUser['role'],
    branchId: user.branchId,
    displayName: user.displayName,
    username: user.username,
  };
}
```

Check `apps/api/src/env.ts` for the exact shape of `AuthedUser` — adjust the returned fields if the type requires different props.

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @crm/api test -- telegram.*auth`
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/telegram/auth.ts apps/api/src/modules/telegram/__tests__/auth.test.ts
git commit -m "feat(telegram): add resolveTelegramUser auth helper"
```

---

### Task 9: Implement callback encoding/parsing (`router.ts` primitive helpers)

**Files:**
- Create: `apps/api/src/modules/telegram/router.ts`
- Create: `apps/api/src/modules/telegram/__tests__/router.test.ts`

- [ ] **Step 1: Write failing tests**

Create `apps/api/src/modules/telegram/__tests__/router.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import { encodeCallback, parseCallback } from '../router.js';

describe('callback encoding', () => {
  it('round-trips simple callback', () => {
    const data = encodeCallback('l.acc', ['01HXYZABCD1234567890ABCDEF']);
    const parsed = parseCallback(data);
    expect(parsed).toEqual({ action: 'l.acc', args: ['01HXYZABCD1234567890ABCDEF'] });
  });

  it('round-trips multi-arg callback', () => {
    const data = encodeCallback('l.st', ['01HXYZABCD1234567890ABCDEF', 'contacted']);
    const parsed = parseCallback(data);
    expect(parsed).toEqual({ action: 'l.st', args: ['01HXYZABCD1234567890ABCDEF', 'contacted'] });
  });

  it('returns null for malformed input', () => {
    expect(parseCallback('')).toBeNull();
  });

  it('worst-case length stays under 64 bytes for all known patterns', () => {
    const ULID = '01HXYZABCD1234567890ABCDEF'; // 26 chars
    const samples = [
      encodeCallback('l.acc', [ULID]),
      encodeCallback('l.st', [ULID, 'negotiation']),
      encodeCallback('l.pr', [ULID, 'hot']),
      encodeCallback('l.note', [ULID]),
      encodeCallback('l.close', [ULID]),
      encodeCallback('l.lost', [ULID]),
      encodeCallback('l.det', [ULID]),
      encodeCallback('l.edit', [ULID]),
      encodeCallback('ml.tab', ['active', '99']),
      encodeCallback('nl.src', [ULID]),
      encodeCallback('nl.veh', [ULID]),
      encodeCallback('nl.sale', [ULID]),
      encodeCallback('nl.prio', ['warm']),
      encodeCallback('cp.veh', [ULID]),
      encodeCallback('cp.color', ['Trắng']),
      encodeCallback('cp.pay', ['installment']),
    ];
    for (const s of samples) {
      expect(new TextEncoder().encode(s).length).toBeLessThan(64);
    }
  });
});
```

- [ ] **Step 2: Run tests, verify failure**

Run: `pnpm --filter @crm/api test -- telegram.*router`
Expected: FAIL.

- [ ] **Step 3: Create router with helpers**

Create `apps/api/src/modules/telegram/router.ts`:

```ts
export interface ParsedCallback {
  action: string;
  args: string[];
}

const SEP = ':';

export function encodeCallback(action: string, args: string[] = []): string {
  return [action, ...args].join(SEP);
}

export function parseCallback(data: string): ParsedCallback | null {
  if (!data) return null;
  const [action, ...args] = data.split(SEP);
  if (!action) return null;
  return { action, args };
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @crm/api test -- telegram.*router`
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/telegram/router.ts apps/api/src/modules/telegram/__tests__/router.test.ts
git commit -m "feat(telegram): add callback_data encode/parse with byte-budget test"
```

---

### Task 10: Implement `keyboards.ts` — inline keyboard builders

**Files:**
- Create: `apps/api/src/modules/telegram/keyboards.ts`
- Create: `apps/api/src/modules/telegram/__tests__/keyboards.test.ts`

Keyboards needed (refer spec §3.4 + §5.2 + §6):
- `mainMenuKeyboard(role)` — role-aware menu
- `leadDetailKeyboard(leadId, currentStatus, currentPriority)` — status/priority buttons, hide invalid transitions
- `myLeadsKeyboard(leads, tab, page, pageCount)` — tab selector + lead rows + paginator
- `priorityKeyboard(leadId)`, `statusKeyboard(leadId, currentStatus)`, `confirmKeyboard(yesCb, noCb)`
- New-lead flow keyboards: `sourcesKeyboard`, `vehiclesMultiSelectKeyboard(selected)`, `salesKeyboard`, `priorityKeyboard`
- Close-purchase: `vehiclesKeyboard`, `colorsKeyboard`, `paymentKeyboard`
- `homeBackRow()` — standard `[⬅ Quay lại] [🏠 Menu]` row

- [ ] **Step 1: Write tests**

Create `apps/api/src/modules/telegram/__tests__/keyboards.test.ts`:

```ts
import { describe, it, expect } from 'vitest';
import {
  mainMenuKeyboard,
  priorityKeyboard,
  statusKeyboard,
  confirmKeyboard,
} from '../keyboards.js';

describe('mainMenuKeyboard', () => {
  it('sale sees leads + search + reports + leaderboard', () => {
    const kb = mainMenuKeyboard('sale');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    expect(texts).toContain('📋 Lead của tôi');
    expect(texts).toContain('🔍 Tra khách');
    expect(texts).toContain('📊 Báo cáo tôi');
    expect(texts).toContain('🏆 Xếp hạng');
  });
  it('marketing sees create-lead + search only', () => {
    const kb = mainMenuKeyboard('marketing');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    expect(texts).toContain('➕ Tạo lead mới');
    expect(texts).toContain('🔍 Tra khách');
    expect(texts.some(t => t.includes('Lead của tôi'))).toBe(false);
  });
  it('admin gets URL button only', () => {
    const kb = mainMenuKeyboard('admin', 'https://crm.example');
    expect(kb.inline_keyboard[0][0].url).toBe('https://crm.example');
  });
});

describe('statusKeyboard', () => {
  it('hides current status button', () => {
    const kb = statusKeyboard('leadX', 'contacted');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    expect(texts.some(t => t.includes('Đã liên hệ'))).toBe(false);
  });
  it('includes purchase + lost for active leads', () => {
    const kb = statusKeyboard('leadX', 'contacted');
    const texts = kb.inline_keyboard.flat().map(b => b.text);
    expect(texts.some(t => t.includes('Chốt xe'))).toBe(true);
    expect(texts.some(t => t.includes('Mất lead'))).toBe(true);
  });
});

describe('confirmKeyboard', () => {
  it('contains yes + no with provided callbacks', () => {
    const kb = confirmKeyboard('yes.cb', 'no.cb');
    expect(kb.inline_keyboard[0][0].callback_data).toBe('yes.cb');
    expect(kb.inline_keyboard[0][1].callback_data).toBe('no.cb');
  });
});
```

- [ ] **Step 2: Run tests to verify failure**

Run: `pnpm --filter @crm/api test -- telegram.*keyboards`
Expected: FAIL — module not found.

- [ ] **Step 3: Implement keyboards**

Create `apps/api/src/modules/telegram/keyboards.ts`:

```ts
import type { TelegramInlineKeyboard } from '@crm/telegram/client';
import { encodeCallback } from './router.js';

type Btn = { text: string; callback_data?: string; url?: string };

export function mainMenuKeyboard(role: string, appUrl?: string): TelegramInlineKeyboard {
  if (role === 'sale') {
    return {
      inline_keyboard: [
        [
          { text: '📋 Lead của tôi', callback_data: encodeCallback('ml.tab', ['active', '1']) },
          { text: '🔍 Tra khách', callback_data: encodeCallback('cs.start') },
        ],
        [
          { text: '📊 Báo cáo tôi', callback_data: encodeCallback('rp.me') },
          { text: '🏆 Xếp hạng', callback_data: encodeCallback('rp.board') },
        ],
      ],
    };
  }
  if (role === 'marketing') {
    return {
      inline_keyboard: [
        [
          { text: '➕ Tạo lead mới', callback_data: encodeCallback('nl.start') },
          { text: '🔍 Tra khách', callback_data: encodeCallback('cs.start') },
        ],
      ],
    };
  }
  // admin / super_admin
  return { inline_keyboard: [[{ text: '🔗 Mở CRM', url: appUrl ?? 'https://example.com' }]] };
}

export function homeBackRow(backCallback?: string): Btn[] {
  const row: Btn[] = [];
  if (backCallback) row.push({ text: '⬅ Quay lại', callback_data: backCallback });
  row.push({ text: '🏠 Menu', callback_data: encodeCallback('menu') });
  return row;
}

export function priorityKeyboard(leadId: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [[
      { text: '🔥 Nóng', callback_data: encodeCallback('l.pr', [leadId, 'hot']) },
      { text: '🟡 Ấm', callback_data: encodeCallback('l.pr', [leadId, 'warm']) },
      { text: '🔵 Lạnh', callback_data: encodeCallback('l.pr', [leadId, 'cold']) },
    ]],
  };
}

const STATUS_FLOW = [
  { key: 'contacted', label: '📞 Đã liên hệ' },
  { key: 'test_drive', label: '🏎 Đã lái thử' },
  { key: 'negotiation', label: '🤝 Đàm phán' },
  { key: 'deposited', label: '💰 Đặt cọc' },
];

export function statusKeyboard(leadId: string, currentStatus: string): TelegramInlineKeyboard {
  const rows: Btn[][] = [];
  // Show status transitions (skip current)
  const available = STATUS_FLOW.filter(s => s.key !== currentStatus);
  for (let i = 0; i < available.length; i += 2) {
    rows.push(
      available.slice(i, i + 2).map(s => ({
        text: s.label,
        callback_data: encodeCallback('l.st', [leadId, s.key]),
      })),
    );
  }
  // Purchase + Lost (destructive — own row)
  if (currentStatus !== 'purchased' && currentStatus !== 'lost') {
    rows.push([
      { text: '🎉 Chốt xe', callback_data: encodeCallback('l.close', [leadId]) },
      { text: '❌ Mất lead', callback_data: encodeCallback('l.lost', [leadId]) },
    ]);
  }
  return { inline_keyboard: rows };
}

export function leadDetailKeyboard(
  leadId: string,
  currentStatus: string,
  canAccept: boolean,
): TelegramInlineKeyboard {
  const rows: Btn[][] = [];
  if (canAccept) {
    rows.push([{ text: '✅ Tiếp nhận', callback_data: encodeCallback('l.acc', [leadId]) }]);
  }
  // Merge status keyboard rows
  rows.push(...statusKeyboard(leadId, currentStatus).inline_keyboard);
  // Priority row
  rows.push(priorityKeyboard(leadId).inline_keyboard[0]);
  // Note + edit
  rows.push([
    { text: '📝 Thêm ghi chú', callback_data: encodeCallback('l.note', [leadId]) },
    { text: '✏ Sửa thông tin', callback_data: encodeCallback('l.edit', [leadId]) },
  ]);
  rows.push(homeBackRow(encodeCallback('ml.tab', ['active', '1'])));
  return { inline_keyboard: rows };
}

export function confirmKeyboard(yesCb: string, noCb: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [[
      { text: '✅ Xác nhận', callback_data: yesCb },
      { text: '↩ Hủy', callback_data: noCb },
    ]],
  };
}

export function leadAssignedDmKeyboard(leadId: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [
      [
        { text: '✅ Tiếp nhận', callback_data: encodeCallback('l.acc', [leadId]) },
        { text: '🔥 Đánh dấu Nóng', callback_data: encodeCallback('l.pr', [leadId, 'hot']) },
      ],
      [
        { text: '📝 Thêm ghi chú', callback_data: encodeCallback('l.note', [leadId]) },
        { text: '📋 Xem chi tiết', callback_data: encodeCallback('l.det', [leadId]) },
      ],
    ],
  };
}

export function skipOrCancelKeyboard(skipCb: string, cancelCb: string): TelegramInlineKeyboard {
  return {
    inline_keyboard: [[
      { text: '⏭ Bỏ qua', callback_data: skipCb },
      { text: '↩ Hủy', callback_data: cancelCb },
    ]],
  };
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @crm/api test -- telegram.*keyboards`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/telegram/keyboards.ts apps/api/src/modules/telegram/__tests__/keyboards.test.ts
git commit -m "feat(telegram): add inline keyboard builders"
```

---

## Phase 4 — Webhook foundation + /menu + /start regression

### Task 11: Refactor webhook.ts to dispatch through new router, preserve /start

**Files:**
- Modify: `apps/api/src/modules/telegram/webhook.ts`
- Create: `apps/api/src/modules/telegram/handlers/start.ts`
- Create: `apps/api/src/modules/telegram/handlers/menu.ts`
- Modify: `apps/api/src/env.ts` (add `TELEGRAM_WEBHOOK_SECRET` binding type)

- [ ] **Step 1: Add secret binding type**

In `apps/api/src/env.ts`, find the `CloudflareBindings` interface and add:

```ts
TELEGRAM_WEBHOOK_SECRET: string;
APP_URL: string;  // if not already present
```

- [ ] **Step 2: Update wrangler.toml (local dev)**

Modify `apps/api/wrangler.toml` — add placeholder to `[vars]` (dev) or note that secret is set via `wrangler secret put`. For local dev use a `.dev.vars` file with:
```
TELEGRAM_WEBHOOK_SECRET=devsecret
```

- [ ] **Step 3: Create handlers/start.ts (migrate existing logic)**

Create `apps/api/src/modules/telegram/handlers/start.ts` with the existing `/start` reply logic extracted from `webhook.ts`. Signature:

```ts
import { sendTelegramMessage } from '@crm/telegram/client';

export async function handleStart(
  chatId: string,
  firstName: string | undefined,
  botToken: string,
): Promise<void> {
  const name = firstName ?? 'bạn';
  const reply = [
    `Xin chào ${name}! 👋`,
    ``,
    `<b>Chat ID của bạn là:</b>`,
    `<code>${chatId}</code>`,
    ``,
    `📋 Copy số trên → mở CRM → vào mục <b>Telegram</b> → dán vào ô Chat ID → bấm Kết nối.`,
    ``,
    `Sau khi kết nối, bạn sẽ nhận thông báo lead mới, nhắc nhở và báo cáo qua đây.`,
  ].join('\n');
  await sendTelegramMessage(chatId, reply, botToken);
}

export async function handleIdCommand(chatId: string, botToken: string): Promise<void> {
  await sendTelegramMessage(chatId, `Chat ID của bạn: <code>${chatId}</code>`, botToken);
}
```

- [ ] **Step 4: Create handlers/menu.ts**

```ts
import { sendTelegramMessage } from '@crm/telegram/client';
import type { AuthedUser } from '../../../env.js';
import { mainMenuKeyboard } from '../keyboards.js';

export async function handleMenu(
  chatId: string,
  user: AuthedUser,
  botToken: string,
  appUrl?: string,
): Promise<void> {
  if (user.role === 'admin' || user.role === 'super_admin') {
    const text = `👋 Bạn vẫn nhận thông báo qua đây.\nCác thao tác quản trị vui lòng dùng website.`;
    await sendTelegramMessage(chatId, text, botToken, { replyMarkup: mainMenuKeyboard(user.role, appUrl) });
    return;
  }
  const greeting = `👋 Xin chào, <b>${user.displayName}</b>!\n\nBạn muốn làm gì?`;
  await sendTelegramMessage(chatId, greeting, botToken, { replyMarkup: mainMenuKeyboard(user.role) });
}
```

- [ ] **Step 5: Rewrite webhook.ts with router dispatch**

Replace contents of `apps/api/src/modules/telegram/webhook.ts`:

```ts
import { Hono } from 'hono';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { createDb } from '../../lib/db.js';
import { sendTelegramMessage, answerCallbackQuery } from '@crm/telegram/client';
import { resolveTelegramUser } from './auth.js';
import { parseCallback } from './router.js';
import { handleStart, handleIdCommand } from './handlers/start.js';
import { handleMenu } from './handlers/menu.js';

interface TelegramUpdate {
  update_id: number;
  message?: {
    chat: { id: number; first_name?: string };
    text?: string;
    from?: { first_name?: string; username?: string };
  };
  callback_query?: {
    id: string;
    from: { id: number; first_name?: string };
    message?: { chat: { id: number } };
    data?: string;
  };
}

// In-memory dedup (accept multi-isolate limitation per spec §8.1)
const seenUpdateIds = new Set<number>();
const DEDUP_CAPACITY = 100;

function markSeen(updateId: number): boolean {
  if (seenUpdateIds.has(updateId)) return false;
  if (seenUpdateIds.size >= DEDUP_CAPACITY) {
    const first = seenUpdateIds.values().next().value;
    if (first !== undefined) seenUpdateIds.delete(first);
  }
  seenUpdateIds.add(updateId);
  return true;
}

export const telegramWebhookRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

telegramWebhookRoutes.post('/webhook', async (c) => {
  // Validate secret
  const secret = c.req.header('X-Telegram-Bot-Api-Secret-Token');
  if (c.env.TELEGRAM_WEBHOOK_SECRET && secret !== c.env.TELEGRAM_WEBHOOK_SECRET) {
    return c.json({ ok: true }); // silent ignore
  }

  let update: TelegramUpdate;
  try {
    update = (await c.req.json()) as TelegramUpdate;
  } catch {
    return c.json({ ok: true });
  }

  if (update.update_id !== undefined && !markSeen(update.update_id)) {
    return c.json({ ok: true }); // duplicate
  }

  try {
    await dispatch(update, c.env);
  } catch (e) {
    console.error('[tg webhook]', e);
  }
  return c.json({ ok: true });
});

async function dispatch(update: TelegramUpdate, env: CloudflareBindings): Promise<void> {
  const db = createDb(env.DB);
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const appUrl = env.APP_URL;

  // --- Callback query path ---
  if (update.callback_query) {
    const cq = update.callback_query;
    const chatId = cq.message?.chat.id.toString();
    if (!chatId) return;
    // Always ack to stop spinner
    await answerCallbackQuery(cq.id, botToken);
    const user = await resolveTelegramUser(db, chatId);
    if (!user) {
      await sendTelegramMessage(chatId, 'Chat ID của bạn chưa được liên kết với tài khoản CRM. Vui lòng liên hệ quản trị viên.', botToken);
      return;
    }
    const parsed = parseCallback(cq.data ?? '');
    if (!parsed) return;
    // Route callback to handler — wired up in Task 12+
    await routeCallback(parsed, chatId, user, env);
    return;
  }

  // --- Message path ---
  const msg = update.message;
  if (!msg?.text) return;
  const chatId = msg.chat.id.toString();
  const firstName = msg.from?.first_name;
  const text = msg.text.trim();

  // Public commands (no auth required)
  if (text === '/start' || text.startsWith('/start ')) {
    await handleStart(chatId, firstName, botToken);
    return;
  }
  if (text === '/id' || text === '/chatid') {
    await handleIdCommand(chatId, botToken);
    return;
  }

  // Auth required for everything else
  const user = await resolveTelegramUser(db, chatId);
  if (!user) {
    await sendTelegramMessage(chatId, 'Chat ID của bạn chưa được liên kết với tài khoản CRM. Vui lòng liên hệ quản trị viên.', botToken);
    return;
  }

  if (text.startsWith('/')) {
    await routeCommand(text, chatId, user, env);
    return;
  }

  // Plain text — check active session (wired up in session-aware tasks below)
  await routeText(text, chatId, user, env);
}

// Placeholders — expanded in subsequent tasks
async function routeCommand(text: string, chatId: string, user: import('../../env.js').AuthedUser, env: CloudflareBindings): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const appUrl = env.APP_URL;
  if (text === '/menu' || text === '/help') {
    await handleMenu(chatId, user, botToken, appUrl);
    return;
  }
  // unknown
  await sendTelegramMessage(chatId, 'Mình không hiểu lệnh này. Bấm /menu để xem các thao tác nhé.', botToken);
}

async function routeCallback(parsed: { action: string; args: string[] }, chatId: string, user: import('../../env.js').AuthedUser, env: CloudflareBindings): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN;
  const appUrl = env.APP_URL;
  if (parsed.action === 'menu') {
    await handleMenu(chatId, user, botToken, appUrl);
    return;
  }
  // other actions filled in by subsequent tasks
  await sendTelegramMessage(chatId, 'Thao tác này chưa được hỗ trợ. Bấm /menu.', botToken);
}

async function routeText(text: string, chatId: string, user: import('../../env.js').AuthedUser, env: CloudflareBindings): Promise<void> {
  const botToken = env.TELEGRAM_BOT_TOKEN;
  // Check session first (filled in by session-aware tasks)
  await sendTelegramMessage(chatId, 'Mình không hiểu. Bấm /menu để xem các thao tác.', botToken);
}
```

- [ ] **Step 6: Write regression test for /start**

Create `apps/api/src/modules/telegram/__tests__/webhook-start.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';

describe('POST /api/v1/telegram/webhook — /start', () => {
  it('replies with chat id for /start', async () => {
    const { app, env } = await setupTestApp();
    const fetchSpy = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchSpy);

    const res = await app.fetch(
      new Request('http://test.local/api/v1/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          update_id: 1,
          message: { chat: { id: 9999, first_name: 'Nam' }, text: '/start', from: { first_name: 'Nam' } },
        }),
      }),
      env as any,
    );
    expect(res.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalled();
    const call = fetchSpy.mock.calls[0];
    expect(call[0]).toContain('sendMessage');
    const body = JSON.parse(call[1].body);
    expect(body.text).toContain('9999');
  });
});
```

- [ ] **Step 7: Run test**

Run: `pnpm --filter @crm/api test -- webhook-start`
Expected: PASS.

- [ ] **Step 8: Commit**

```bash
git add apps/api/src/modules/telegram/ apps/api/src/env.ts apps/api/wrangler.toml apps/api/.dev.vars
git commit -m "feat(telegram): router-based webhook with /start + /menu dispatch"
```

---

### Task 12: Test + wire `/menu` for all 3 role outcomes

**Files:**
- Create: `apps/api/src/modules/telegram/__tests__/webhook-menu.test.ts`

- [ ] **Step 1: Write integration tests**

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';

function postWebhook(app: any, env: any, body: any) {
  return app.fetch(
    new Request('http://test.local/api/v1/telegram/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
    }),
    env as any,
  );
}

describe('POST /api/v1/telegram/webhook — /menu', () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it('sale sees lead + report buttons', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 2,
      message: { chat: { id: 111 }, text: '/menu', from: {} },
    });

    const body = JSON.parse(fetchSpy.mock.calls[0][1].body);
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts).toContain('📋 Lead của tôi');
  });

  it('unknown chatId gets liaison message', async () => {
    const { app, env } = await setupTestApp();
    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await postWebhook(app, env, {
      update_id: 3,
      message: { chat: { id: 404404 }, text: '/menu', from: {} },
    });

    const body = JSON.parse(fetchSpy.mock.calls[0][1].body);
    expect(body.text).toContain('chưa được liên kết');
  });
});
```

- [ ] **Step 2: Run tests**

Run: `pnpm --filter @crm/api test -- webhook-menu`
Expected: PASS (2 tests).

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/modules/telegram/__tests__/webhook-menu.test.ts
git commit -m "test(telegram): integration tests for /menu role variants"
```

---

## Phase 5 — Sale: my leads + detail + core actions

### Task 13: Implement `myLeads.ts` handler + `ml.tab` callback

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/myLeads.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts` (route `ml.tab`)
- Create: `apps/api/src/modules/telegram/__tests__/myleads.test.ts`

Tabs (spec §6.2):
- `need` = status `uncontacted` (🔥 Cần làm)
- `active` = status ∈ `{new, contacted, test_drive, negotiation, deposited}` (⏳ Đang xử lý)
- `done` = status ∈ `{purchased, lost}` (✅ Đã chốt)

Sort: priority desc (hot, warm, cold), `lastStatusAt` desc. Page size: 5.

- [ ] **Step 1: Write failing test**

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { createUsersRepo } from '../../users/repo.js';

describe('/mylead flow', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('lists leads in active tab for a sale', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    await createUsersRepo(db).update(seeds.saleCs1A.id, { telegramChatId: '111' });

    const fetchSpy = vi.fn().mockResolvedValue(new Response(JSON.stringify({ ok: true })));
    vi.stubGlobal('fetch', fetchSpy);

    await app.fetch(
      new Request('http://test.local/api/v1/telegram/webhook', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          update_id: 50,
          message: { chat: { id: 111 }, text: '/mylead', from: {} },
        }),
      }),
      env as any,
    );

    // Assert we made a sendMessage call with tab selector buttons
    const calls = fetchSpy.mock.calls;
    const lastSend = calls[calls.length - 1];
    const body = JSON.parse(lastSend[1].body);
    expect(body.text).toContain('Lead của bạn');
    const texts = body.reply_markup.inline_keyboard.flat().map((b: any) => b.text);
    expect(texts.some((t: string) => t.includes('Cần làm'))).toBe(true);
  });
});
```

- [ ] **Step 2: Create handler**

Create `apps/api/src/modules/telegram/handlers/myLeads.ts`:

```ts
import type { AuthedUser, CloudflareBindings } from '../../../env.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { encodeCallback } from '../router.js';
import { homeBackRow } from '../keyboards.js';

const TAB_STATUSES: Record<string, string[]> = {
  need: ['uncontacted'],
  active: ['new', 'contacted', 'test_drive', 'negotiation', 'deposited'],
  done: ['purchased', 'lost'],
};
const TAB_LABEL: Record<string, string> = {
  need: '🔥 Cần làm',
  active: '⏳ Đang xử lý',
  done: '✅ Đã chốt',
};
const PAGE_SIZE = 5;

// Default tab = 'active' to match the main-menu keyboard's `ml.tab:active:1` callback
// (daily-use flow: sale opens menu → lands on "đang xử lý" not "cần làm").
export async function handleMyLeads(
  chatId: string,
  user: AuthedUser,
  env: CloudflareBindings,
  tab: string = 'active',
  page: number = 1,
): Promise<void> {
  const db = createDb(env.DB);
  const statuses = TAB_STATUSES[tab] ?? TAB_STATUSES.need;
  const leadsRepo = createLeadsRepo(db);

  // Use existing list() service-agnostic method: pass forceSaleId=user.id via list.
  // If leadsRepo.list() doesn't support status[] (array), use multiple calls or a new repo method.
  // For simplicity, do a scoped query directly here.
  const { rows, total } = await leadsRepo.list({
    status: statuses.length === 1 ? statuses[0] : undefined,
    page,
    pageSize: PAGE_SIZE,
    sort: 'priority_lastStatus',
    forceSaleId: user.id,
  });

  // If we need multi-status filter, fall back to client-side filter after fetching.
  // (TODO: add array-status support in leadsRepo.list if not there yet — see Task 13b.)

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const lines = [
    `📋 <b>Lead của bạn</b>`,
    `Tab: ${TAB_LABEL[tab]} (${total})`,
    ``,
  ];
  if (rows.length === 0) {
    lines.push('Chưa có lead nào trong tab này.');
  } else {
    rows.forEach((l, i) => {
      const prioEmoji = l.priority === 'hot' ? '🔴' : l.priority === 'cold' ? '🔵' : '🟡';
      lines.push(`${i + 1}. ${prioEmoji} ${l.customerName ?? 'Chưa có tên'} — ${l.customerPhone ?? ''} (${l.status})`);
    });
    lines.push('', `Trang ${page}/${totalPages}`);
  }

  // Build keyboard
  const tabRow = (['need', 'active', 'done'] as const).map(t => ({
    text: (t === tab ? '✓ ' : '') + TAB_LABEL[t],
    callback_data: encodeCallback('ml.tab', [t, '1']),
  }));
  const leadRows = rows.map((l, i) => [{
    text: `${i + 1}. ${l.customerPhone ?? l.id.slice(0, 8)}`,
    callback_data: encodeCallback('l.det', [l.id]),
  }]);
  const pagRow: { text: string; callback_data: string }[] = [];
  if (page > 1) pagRow.push({ text: '⬅ Trước', callback_data: encodeCallback('ml.tab', [tab, String(page - 1)]) });
  if (page < totalPages) pagRow.push({ text: 'Sau ➡', callback_data: encodeCallback('ml.tab', [tab, String(page + 1)]) });

  const keyboard = { inline_keyboard: [tabRow, ...leadRows, ...(pagRow.length ? [pagRow] : []), homeBackRow()] };

  await sendTelegramMessage(chatId, lines.join('\n'), env.TELEGRAM_BOT_TOKEN, { replyMarkup: keyboard });
}
```

- [ ] **Step 3: Inspect `leadsRepo.list()` signature**

Open `apps/api/src/modules/leads/repo.ts` and verify:
- Does `list()` return rows with `customerName`, `customerPhone` joined? If not, note this for Step 4.
- Does `sort` accept `priority_lastStatus` or similar? If different key, adjust.
- Does `forceSaleId` scope results? (Check service at `leadsService.listLeadsService` — yes, it does.)

If the sort key / row shape doesn't match, **adjust the handler** accordingly. If multi-status filter is needed and not supported, add a repo method `listByStatuses(statuses, saleId, page, pageSize, sort)` in a separate small step and call that instead.

- [ ] **Step 4 (conditional): Add `listByStatuses` to leadsRepo if needed**

If `list()` doesn't support array of statuses, add to `apps/api/src/modules/leads/repo.ts`:

```ts
async listByStatusesForSale(params: {
  saleId: string;
  statuses: string[];
  page: number;
  pageSize: number;
}): Promise<{ rows: Array<LeadRow & { customerName?: string; customerPhone?: string }>; total: number }> {
  // implement using drizzle inArray + order by priority CASE + lastStatusAt desc
}
```

Write a unit test for it first (TDD).

- [ ] **Step 5: Wire `/mylead` command and `ml.tab` callback in webhook.ts**

In `webhook.ts` `routeCommand`, add:
```ts
if (text === '/mylead') {
  const { handleMyLeads } = await import('./handlers/myLeads.js');
  await handleMyLeads(chatId, user, env, 'active', 1);
  return;
}
```

In `routeCallback`, add:
```ts
if (parsed.action === 'ml.tab') {
  const [tab, pageStr] = parsed.args;
  const { handleMyLeads } = await import('./handlers/myLeads.js');
  await handleMyLeads(chatId, user, env, tab, Number(pageStr) || 1);
  return;
}
```

- [ ] **Step 6: Run tests**

Run: `pnpm --filter @crm/api test -- myleads`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/api/src/modules/telegram/ apps/api/src/modules/leads/repo.ts
git commit -m "feat(telegram): /mylead list with tabs and pagination"
```

---

### Task 14: Lead detail view (`l.det`)

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/leadDetail.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`
- Create: `apps/api/src/modules/telegram/__tests__/leadDetail.test.ts`

- [ ] **Step 1: Write failing test**

Test verifies: bot sends detail message + keyboard with status/priority/note/close buttons when `l.det:<leadId>` callback fires.

- [ ] **Step 2: Create handler**

Create `apps/api/src/modules/telegram/handlers/leadDetail.ts`:

```ts
import type { AuthedUser, CloudflareBindings } from '../../../env.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { formatLeadDetail, type FullLeadInfo } from '@crm/telegram/templates';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { getLeadDetailService } from '../../leads/service.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import { leadDetailKeyboard } from '../keyboards.js';

export async function handleLeadDetail(
  chatId: string,
  user: AuthedUser,
  env: CloudflareBindings,
  leadId: string,
): Promise<void> {
  const db = createDb(env.DB);
  try {
    const detail = await getLeadDetailService(
      { db, leadsRepo: createLeadsRepo(db), customersRepo: createCustomersRepo(db), usersRepo: createUsersRepo(db), appUrl: env.APP_URL },
      user,
      leadId,
    );
    const info: FullLeadInfo = {
      customerName: detail.customer.fullName ?? 'Chưa có tên',
      customerPhone: detail.customer.phone,
      customerArea: detail.customer.area,
      sourceId: detail.lead.sourceId,
      priority: detail.lead.priority,
      vehicleNames: detail.vehicles?.map(v => v.name) ?? [],
      status: detail.lead.status,
      saleNote: detail.lead.saleNote,
      lastStatusAt: detail.lead.lastStatusAt,
    };
    const canAccept = detail.lead.status === 'uncontacted' && detail.lead.assignedSaleId === user.id;
    const kb = leadDetailKeyboard(leadId, detail.lead.status, canAccept);
    await sendTelegramMessage(chatId, formatLeadDetail(info), env.TELEGRAM_BOT_TOKEN, { replyMarkup: kb });
  } catch (e: any) {
    const msg = e?.code === 'not_found' ? 'Lead này không còn tồn tại hoặc bạn không có quyền xem.' : 'Có lỗi xảy ra. Thử lại hoặc báo admin.';
    await sendTelegramMessage(chatId, msg, env.TELEGRAM_BOT_TOKEN);
  }
}
```

Note: `getLeadDetailService` return shape — verify by reading `apps/api/src/modules/leads/service.ts` and `repo.ts`. Adjust field access accordingly (e.g., `detail.vehicles` may be named differently).

- [ ] **Step 3: Wire `l.det` callback in webhook.ts**

```ts
if (parsed.action === 'l.det') {
  const { handleLeadDetail } = await import('./handlers/leadDetail.js');
  await handleLeadDetail(chatId, user, env, parsed.args[0]);
  return;
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @crm/api test -- leadDetail`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/telegram/
git commit -m "feat(telegram): lead detail view with action buttons"
```

---

### Task 15: Accept, change status, change priority callbacks

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/leadActions.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`
- Create: `apps/api/src/modules/telegram/__tests__/leadActions.test.ts`

- [ ] **Step 1: Write failing tests**

Cover:
- `l.acc:<id>` → lead becomes `new`, activity log has `accepted`.
- `l.st:<id>:contacted` → lead.status = `contacted`.
- `l.pr:<id>:hot` → lead.priority = `hot`.
- Stale callback (lead already purchased) → replies "đã đổi trạng thái".
- Permission error (sale tries to change another sale's lead) → replies "không có quyền".

- [ ] **Step 2: Implement handler**

Create `apps/api/src/modules/telegram/handlers/leadActions.ts`:

```ts
import type { AuthedUser, CloudflareBindings } from '../../../env.js';
import { sendTelegramMessage } from '@crm/telegram/client';
import { createDb } from '../../../lib/db.js';
import { createLeadsRepo } from '../../leads/repo.js';
import { createCustomersRepo } from '../../customers/repo.js';
import { createUsersRepo } from '../../users/repo.js';
import {
  acceptLeadService,
  changeStatusService,
  changePriorityService,
} from '../../leads/service.js';
import { handleLeadDetail } from './leadDetail.js';

function deps(env: CloudflareBindings) {
  const db = createDb(env.DB);
  return { db, leadsRepo: createLeadsRepo(db), customersRepo: createCustomersRepo(db), usersRepo: createUsersRepo(db), appUrl: env.APP_URL };
}

async function safeCall(
  chatId: string,
  env: CloudflareBindings,
  fn: () => Promise<void>,
): Promise<void> {
  try {
    await fn();
  } catch (e: any) {
    const code = e?.code ?? '';
    let msg = 'Có lỗi xảy ra. Thử lại hoặc báo admin.';
    if (code === 'not_found') msg = 'Lead này không còn tồn tại hoặc bạn không có quyền xem.';
    else if (code === 'bad_request' || code === 'conflict') {
      msg = e.message?.includes('already') ? 'Lead này đã đổi trạng thái. Bấm /mylead xem danh sách mới nhất.' : e.message ?? msg;
    }
    else if (code === 'forbidden') msg = 'Bạn không có quyền thực hiện thao tác này.';
    await sendTelegramMessage(chatId, msg, env.TELEGRAM_BOT_TOKEN);
    console.error('[bot leadActions]', e);
  }
}

export async function handleAccept(chatId: string, user: AuthedUser, env: CloudflareBindings, leadId: string): Promise<void> {
  await safeCall(chatId, env, async () => {
    await acceptLeadService(deps(env), user, leadId);
    await sendTelegramMessage(chatId, '✅ Đã tiếp nhận.', env.TELEGRAM_BOT_TOKEN);
    await handleLeadDetail(chatId, user, env, leadId);
  });
}

export async function handleChangeStatus(chatId: string, user: AuthedUser, env: CloudflareBindings, leadId: string, status: string): Promise<void> {
  await safeCall(chatId, env, async () => {
    await changeStatusService(deps(env), user, leadId, status, null);
    await sendTelegramMessage(chatId, `✅ Đã đổi trạng thái sang ${status}.`, env.TELEGRAM_BOT_TOKEN);
    await handleLeadDetail(chatId, user, env, leadId);
  });
}

export async function handleChangePriority(chatId: string, user: AuthedUser, env: CloudflareBindings, leadId: string, priority: 'hot'|'warm'|'cold'): Promise<void> {
  await safeCall(chatId, env, async () => {
    await changePriorityService(deps(env), user, leadId, priority);
    await sendTelegramMessage(chatId, `✅ Đã đổi ưu tiên.`, env.TELEGRAM_BOT_TOKEN);
    await handleLeadDetail(chatId, user, env, leadId);
  });
}
```

Note: verify error class names match actual errors thrown by services. Check `apps/api/src/lib/errors.ts` for exact `.code` values.

- [ ] **Step 3: Wire callbacks**

In `webhook.ts` `routeCallback`:
```ts
if (parsed.action === 'l.acc') {
  const { handleAccept } = await import('./handlers/leadActions.js');
  await handleAccept(chatId, user, env, parsed.args[0]);
  return;
}
if (parsed.action === 'l.st') {
  const [leadId, status] = parsed.args;
  if (status === 'lost') {
    // defer to Task 16 (lost flow with confirm + reason)
    const { handleLostStart } = await import('./handlers/leadLost.js');
    await handleLostStart(chatId, user, env, leadId);
    return;
  }
  const { handleChangeStatus } = await import('./handlers/leadActions.js');
  await handleChangeStatus(chatId, user, env, leadId, status);
  return;
}
if (parsed.action === 'l.pr') {
  const [leadId, prio] = parsed.args;
  const { handleChangePriority } = await import('./handlers/leadActions.js');
  await handleChangePriority(chatId, user, env, leadId, prio as 'hot'|'warm'|'cold');
  return;
}
```

- [ ] **Step 4: Run tests**

Run: `pnpm --filter @crm/api test -- leadActions`
Expected: PASS (≥3 core + edge cases).

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/telegram/
git commit -m "feat(telegram): accept, change status, change priority callbacks"
```

---

### Task 16: Mark lost with confirm + optional reason (state machine)

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/leadLost.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`
- Create: `apps/api/src/modules/telegram/__tests__/leadLost.test.ts`

Flow:
1. `l.lost:<id>` → confirm `[✅ Xác nhận mất] [↩ Hủy]` (callbacks `ll.confirm:<id>` / `ll.cancel`).
2. `ll.confirm:<id>` → prompt "Nhập lý do (tùy chọn):" → save session `lost_reason:<id>` + keyboard `[⏭ Bỏ qua]`.
3. Session active: message text → changeStatusService(..., 'lost', note=text); callback `lr.skip` → without note.

- [ ] **Step 1: Write failing tests** covering 3-state machine.

- [ ] **Step 2: Implement `handleLostStart`, `handleLostConfirm`, `handleLostSkip` + session check in `routeText`**

In `leadLost.ts` — **exported signatures (must match callers in Task 15 Step 3 dispatch):**
```ts
export async function handleLostStart(
  chatId: string, user: AuthedUser, env: CloudflareBindings, leadId: string,
): Promise<void> { /* reply confirm prompt with [✅ Xác nhận mất] [↩ Hủy] */ }

export async function handleLostConfirm(
  chatId: string, user: AuthedUser, env: CloudflareBindings, leadId: string,
): Promise<void> { /* upsert session lost_reason:<id>, reply "Nhập lý do (tùy chọn):" + [⏭ Bỏ qua] */ }

export async function handleLostSkip(
  chatId: string, user: AuthedUser, env: CloudflareBindings,
): Promise<void> { /* read session, call changeStatusService(..., 'lost', null), clear session */ }

export async function handleLostReasonText(
  chatId: string, user: AuthedUser, env: CloudflareBindings, leadId: string, text: string,
): Promise<void> { /* call changeStatusService(..., 'lost', text), clear session, refresh detail */ }
```

Modify webhook `routeText`:

```ts
async function routeText(text, chatId, user, env) {
  const db = createDb(env.DB);
  const sessionRepo = createSessionRepo(db);
  const session = await sessionRepo.get(chatId);
  if (session?.stateKey.startsWith('lost_reason:')) {
    const leadId = session.stateKey.split(':')[1];
    const { handleLostReasonText } = await import('./handlers/leadLost.js');
    await handleLostReasonText(chatId, user, env, leadId, text);
    return;
  }
  // ... other state keys in future tasks
  await sendTelegramMessage(chatId, 'Mình không hiểu. Bấm /menu để xem các thao tác.', env.TELEGRAM_BOT_TOKEN);
}
```

Wire callbacks `ll.confirm`, `ll.cancel`, `lr.skip` in `routeCallback`.

- [ ] **Step 3: Run tests**

Run: `pnpm --filter @crm/api test -- leadLost`
Expected: PASS.

- [ ] **Step 4: Commit**

```bash
git add apps/api/src/modules/telegram/
git commit -m "feat(telegram): mark-lost with confirm + optional reason flow"
```

---

### Task 17: Add sale note (single-step text capture)

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/addNote.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`
- Create: `apps/api/src/modules/telegram/__tests__/addNote.test.ts`

Flow:
1. `l.note:<id>` → session `add_note:<leadId>` + reply "Nhập ghi chú..."
2. Next text message → `addNoteService(..., 'sale')`, clear session, refresh detail.
3. `/cancel` clears session.

- [ ] **Step 1-5: TDD as above**

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(telegram): add sale note via text input session"
```

---

### Task 18: Close purchase — 6-step state machine

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/closePurchase.ts`
- Create: `apps/api/src/modules/telegram/__tests__/closePurchase.test.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`

State machine steps (spec §6.6):
1. Choose vehicle → buttons from `vehicleModels` (active only)
2. Choose color → hard-coded list + skip
3. Enter price (text) → parse "42tr" / "42000000" / "42 triệu"
4. Payment method → cash / installment buttons
5. Invoice number (text or skip)
6. Summary → confirm

`stateKey = 'close_purchase:<leadId>'`
`stateData = { step: 1..6, inputs: { vehicleModelId?, color?, salePrice?, paymentMethod?, invoiceNumber? } }`

- [ ] **Step 1: Write integration test for full happy path**

Test simulates button + text sequence until confirm → assert `leadPurchases` row inserted with correct fields, lead status=purchased.

- [ ] **Step 2: Write test for price parsing**

```ts
import { parsePriceInput } from '../handlers/closePurchase.js';
describe('parsePriceInput', () => {
  it('parses "42000000"', () => expect(parsePriceInput('42000000')).toBe(42_000_000));
  it('parses "42tr"', () => expect(parsePriceInput('42tr')).toBe(42_000_000));
  it('parses "42 triệu"', () => expect(parsePriceInput('42 triệu')).toBe(42_000_000));
  it('parses "42.5tr" → 42500000', () => expect(parsePriceInput('42.5tr')).toBe(42_500_000));
  it('rejects too low', () => expect(parsePriceInput('1000')).toBeNull());
  it('rejects too high', () => expect(parsePriceInput('6000000000')).toBeNull());
  it('rejects garbage', () => expect(parsePriceInput('abc')).toBeNull());
});
```

- [ ] **Step 3: Implement**

Create `closePurchase.ts` with:
- `parsePriceInput(text: string): number | null`
- `handleCloseStart(chatId, user, env, leadId)` — load vehicleModels, send step 1
- `handleCloseCallback(chatId, user, env, parsed)` — handles cp.veh / cp.color / cp.pay / cp.confirm / cp.cancel
- `handleCloseText(chatId, user, env, session, text)` — handles price input (step 3) and invoice (step 5)

Read `vehicleModels` via `createCatalogRepo(db)` (or equivalent existing method). Check `apps/api/src/modules/catalog/repo.ts` for available query.

- [ ] **Step 4: Wire text session routing in `routeText`**

```ts
if (session?.stateKey.startsWith('close_purchase:')) {
  const { handleCloseText } = await import('./handlers/closePurchase.js');
  await handleCloseText(chatId, user, env, session, text);
  return;
}
```

Wire callbacks `cp.veh`, `cp.color`, `cp.pay`, `cp.confirm`, `cp.cancel` in `routeCallback`.

- [ ] **Step 5: Run tests**

Run: `pnpm --filter @crm/api test -- closePurchase`
Expected: PASS (7 unit + ≥1 integration).

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(telegram): close-purchase 6-step state machine with VND parsing"
```

---

### Task 19: Edit lead info — 3-step state machine

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/editLead.ts`
- Create: `apps/api/src/modules/telegram/__tests__/editLead.test.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`

Steps (spec §6.7): Tên → Khu vực → Xe quan tâm (multi-select). Each step has `[Bỏ qua]`. Final → `updateLeadInfoService`.

- [ ] **Step 1-5: TDD**

Similar shape to close-purchase but 3 steps. Use session `edit_info:<leadId>`.

- [ ] **Step 6: Commit**

```bash
git commit -m "feat(telegram): edit lead info 3-step flow"
```

---

## Phase 6 — Customer search, reports

### Task 20: Customer search by phone

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/customerSearch.ts`
- Create: `apps/api/src/modules/telegram/__tests__/customerSearch.test.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`

- [ ] **Step 1: Write failing tests**

Cover (spec §6.8):
- User bấm `[🔍 Tra khách]` → session `customer_search` + reply "Nhập số điện thoại:".
- Next text with known phone → reply shows: customer name, `totalLeads`, `hasPurchased`, **3 lead gần nhất** (most recent 3, formatted `<status> — <date>`), and button `[📋 Xem lead hiện tại]` **only if** an active (non-terminal) lead exists (callback `l.det:<activeLeadId>`).
- Next text with unknown phone → reply "Chưa có khách với số này" + (when `user.role === 'marketing'`) button `[➕ Tạo lead mới]` (callback `nl.start`).
- Invalid phone format (not 9-11 digits) → reply format hint, session stays active.
- `/cancel` clears session.

- [ ] **Step 2: Implement handler**

Session key: `customer_search`.

Required data fetches:
- `customersRepo.findByPhone(phone)` — add method if missing (returns `CustomerRow | undefined`).
- `customersRepo.listLeadsForCustomer(customerId)` — already exists, returns leads desc by `createdAt`. Take first 3.
- Determine "active lead" = first row where `status NOT IN ('purchased','lost')`.

- [ ] **Step 3: Wire `cs.start` callback + text routing**

`routeCallback`:
```ts
if (parsed.action === 'cs.start') {
  const { handleCustomerSearchStart } = await import('./handlers/customerSearch.js');
  await handleCustomerSearchStart(chatId, user, env);
  return;
}
```

`routeText` (add before fallback):
```ts
if (session?.stateKey === 'customer_search') {
  const { handleCustomerSearchText } = await import('./handlers/customerSearch.js');
  await handleCustomerSearchText(chatId, user, env, text);
  return;
}
```

- [ ] **Step 4: Run tests**

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(telegram): customer search by phone"
```

---

### Task 21: Reports module — `getSaleMonthlyStats` + `getBranchLeaderboard`

**Files:**
- Modify: `apps/api/src/modules/reports/repo.ts` (or create if pattern differs)
- Modify: `apps/api/src/modules/reports/service.ts`
- Create: `apps/api/src/__tests__/integration/reports-sale-stats.test.ts`

Metric definitions (spec §6.9):
- **accepted** = count `leads.acceptedAt` in [monthStart, monthEnd), `assignedSaleId = X`
- **purchased** = count `leads.status='purchased' AND closedAt` in range, `assignedSaleId = X`
- **assigned** = count `leads.assignedAt` in range, `assignedSaleId = X`
- **close rate** = purchased / assigned (0 if assigned=0)
- **hot in progress** (current snapshot, not monthly) = `priority='hot' AND status NOT IN ('purchased','lost') AND assignedSaleId = X`
- **stale 24h** = `status NOT IN ('purchased','lost') AND now - lastStatusAt > 24h AND assignedSaleId = X`

- [ ] **Step 1: TDD `getSaleMonthlyStats(saleId, year, month)`**

Seed test: one sale, multiple leads with different statuses across 2 months; assert returned counts.

- [ ] **Step 2: TDD `getBranchLeaderboard(branchId, year, month)`**

Returns array `{ saleId, displayName, purchased, assigned, closeRate }` sorted by `purchased desc, closeRate desc`.

- [ ] **Step 3: Implement queries**

Use Drizzle + raw SQL as needed for date range filtering.

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(reports): add sale monthly stats + branch leaderboard"
```

---

### Task 22: Report handlers (`rp.me`, `rp.board`)

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/reports.ts`
- Create: `apps/api/src/modules/telegram/__tests__/reports.test.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`

- [ ] **Step 1: TDD** — seed data → trigger `rp.me` and `rp.board` callbacks → assert formatted text contains expected numbers/names.

- [ ] **Step 2: Implement**

Use the new report methods from Task 21. Format per spec §6.9. Include `🎯 bạn` marker on leaderboard row where `saleId === user.id`.

- [ ] **Step 3: Wire `/report` command, `rp.me`, `rp.board`, `rp.prev` (previous month) callbacks**

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(telegram): personal report and branch leaderboard"
```

---

## Phase 7 — Marketing /newlead

### Task 23: `/newlead` 8-step state machine

**Files:**
- Create: `apps/api/src/modules/telegram/handlers/newLead.ts`
- Create: `apps/api/src/modules/telegram/__tests__/newLead.test.ts`
- Modify: `apps/api/src/modules/telegram/webhook.ts`

`stateKey = 'create_lead'`, `stateData = { step, inputs }`.

Steps (spec §6.10):
1. Phone (text, validate 9-11 digits, check duplicate)
2. Name (text)
3. Area (text or skip)
4. Source (buttons from `leadSources.active=true`)
5. Priority (buttons hot/warm/cold)
6. Vehicle interest (multi-select toggle with ✓ markers)
7. Assign to sale (buttons list of active sales; if marketing has branchId, filter)
8. Confirm summary → create

Duplicate handling at step 1: if phone exists → show summary of existing customer + `[📋 Xem khách cũ]` `[➕ Tiếp tục tạo]`.

- [ ] **Step 1: Test duplicate detection flow**

- [ ] **Step 2: Test happy path end-to-end**

Text + button sequence → verify `leads` + `customers` + `lead_vehicle_interests` rows, `emitLeadAssigned` queued (sale gets DM notif).

- [ ] **Step 3: Implement**

Reuse `createLeadService` — no business logic duplication. Call with:
```ts
createLeadService(deps, actor, {
  phone, fullName, area, sourceId, priority,
  vehicleModelIds: [...], assignToSaleId: saleId, adminNote: null,
});
```

Marketing user → sets `assignToSaleId` explicitly.

- [ ] **Step 4: Role guard**

Only `marketing` (and optionally `super_admin` / `admin`) should be allowed to start `/newlead`. Sale attempting → reply "Bạn không có quyền. Dùng /mylead để xem lead được giao."

- [ ] **Step 5: Wire callbacks nl.* + text routing**

- [ ] **Step 6: Run tests**

- [ ] **Step 7: Commit**

```bash
git commit -m "feat(telegram): marketing /newlead 8-step flow"
```

---

## Phase 8 — Existing notifications: add buttons (DM) + group differentiation

### Task 24: Update `emitLeadAssigned` to attach DM keyboard + use group-specific template

**Files:**
- Modify: `apps/api/src/modules/leads/events.ts`
- Modify: `apps/api/src/modules/notifications/repo.ts` (support `replyMarkup` in payload?)
- Modify: `apps/api/src/modules/notifications/service.ts` (dispatcher — pass markup)
- Modify: `packages/db/src/schema.ts` (add `reply_markup` column to notification_log)
- Regenerate migration, update tests.

Current schema has `notification_log.payload: text` — plain text. To attach inline keyboard we need a second column.

- [ ] **Step 1: Add `replyMarkup` column to schema**

```ts
replyMarkup: text('reply_markup'), // nullable JSON
```

- [ ] **Step 2: Generate + apply migration**

```bash
pnpm db:generate
pnpm db:migrate:local
```

- [ ] **Step 3: Update `createNotificationsRepo.insert()` signature**

Accept optional `replyMarkup?: TelegramInlineKeyboard`. Serialize JSON when writing.

- [ ] **Step 4: Update dispatcher (`service.ts`)**

Parse `replyMarkup` and pass via `sendTelegramMessage(..., { replyMarkup })`.

- [ ] **Step 5: Update `emitLeadAssigned`**

DM to sale: attach `leadAssignedDmKeyboard(leadId)`. Group send (if branch has group): use `formatLeadAssignedGroup`, no keyboard.

```ts
// DM sale — attach keyboard
await repo.insert({
  type: 'lead_assigned',
  targetChatId: sale.telegramChatId,
  targetUserId: assignedToUserId,
  relatedLeadId: lead.id,
  payload: formatLeadAssigned(...),
  replyMarkup: leadAssignedDmKeyboard(lead.id),
});

// Group (if configured)
if (lead.branchId) {
  const branch = await ctx.db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
  if (branch?.telegramGroupId) {
    await repo.insert({
      type: 'lead_assigned_group',
      targetChatId: branch.telegramGroupId,
      targetThreadId: branch.telegramTopicId,
      relatedLeadId: lead.id,
      payload: formatLeadAssignedGroup(saleInfo, leadInfo),
    });
  }
}
```

- [ ] **Step 6: Update tests for events / dispatcher / leads integration**

- [ ] **Step 7: Commit**

```bash
git commit -m "feat(notifications): support replyMarkup column; DM lead-assigned attaches action buttons"
```

---

### Task 25: Update stale/hot templates to attach buttons for DM recipients

**Files:**
- Modify: `apps/api/src/modules/notifications/stale.ts`
- Modify: `packages/telegram/src/templates.ts` (optional — if needed)

Apply the same pattern: DM sales gets keyboard `[📋 Xem] [📞 Đã liên hệ] [🔥 Đã xử lý]`; group message stays text-only. Admin DM gets URL button `[📋 Xem trong app]`.

- [ ] **Step 1-3: TDD + implement + tests**

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(notifications): DM stale/hot alerts attach action keyboards"
```

---

### Task 26: Purchase celebration DM to the sale

**Files:**
- Modify: `apps/api/src/modules/leads/events.ts`
- Modify: `packages/telegram/src/templates.ts`

Currently `emitLeadPurchased` only sends to CS group + CEO group. Add DM to sale with personal message (spec §5.4):

```
🎉 Chúc mừng đã chốt lead <tên khách>!
Tổng xe tháng này của bạn: N
```
Buttons: `[📋 Báo cáo tôi] [📋 Lead tiếp theo]`.

- [ ] **Step 1-3: TDD + implement**

Add template `formatPurchaseDmSale(saleName: string, customerName: string, saleMonthlyTotal: number)`. Implement personal count query. Queue DM via repo.

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(notifications): personal DM to sale on purchase close"
```

---

## Phase 9 — Web onboarding + validation

### Task 27: Zod schema — require `telegramChatId` for sale/marketing

**Files:**
- Modify: `packages/shared/src/schemas/user.ts`
- Modify: (callers in `apps/api/src/modules/users/*` and `apps/web/src/…/users-form.tsx`)
- Create: unit tests for schema

- [ ] **Step 1: Test schema**

```ts
describe('createUserInputSchema telegram', () => {
  it('rejects sale without chatId', () => {
    const r = createUserInputSchema.safeParse({
      username: 'u', password: 'Password1', fullName: 'X', displayName: 'X',
      role: 'sale', branchId: 'brX',
    });
    expect(r.success).toBe(false);
  });
  it('accepts sale with chatId', () => { /* ... */ });
  it('accepts admin without chatId', () => { /* ... */ });
});
```

- [ ] **Step 2: Modify schema**

```ts
export const createUserInputSchema = z
  .object({
    username: usernameSchema,
    password: passwordSchema,
    fullName: z.string().min(1).max(100),
    displayName: z.string().min(1).max(100),
    role: roleSchema,
    branchId: idSchema.nullable(),
    phone: z.string().nullable().optional(),
    telegramChatId: z.string().regex(/^\d{6,15}$/).nullable().optional(),
  })
  .refine(
    (v) => /* branch rule */ v.role === 'super_admin' || v.role === 'marketing' ? v.branchId === null : v.branchId !== null,
    { message: '...existing message' },
  )
  .refine(
    (v) => (v.role === 'sale' || v.role === 'marketing') ? !!v.telegramChatId : true,
    { message: 'Telegram Chat ID bắt buộc với vai trò sale và marketing' },
  );
```

Same pattern for `updateUserInputSchema` (but only enforce if role changes — may need current role from context). For simplicity keep `updateUserInputSchema` permissive and rely on UI to validate when role changes.

- [ ] **Step 3: Run tests + typecheck**

- [ ] **Step 4: Commit**

```bash
git commit -m "feat(users): require telegramChatId for sale and marketing roles"
```

---

### Task 28: Web users form — required field + help copy + warning badge

**Files:**
- Modify: `apps/web/src/pages/users/*.tsx` (form for create + edit)
- Modify: `apps/web/src/pages/users/index.tsx` or list component (badge)

- [ ] **Step 1: Update form**

- Mark Telegram Chat ID field as required (asterisk) when role ∈ {sale, marketing}.
- Add inline help block:
  ```
  ℹ️ Cách lấy Chat ID:
  1. Nhân viên mở Telegram, tìm bot hoặc link t.me/[tên bot]
  2. Bấm "Start" (hoặc gõ /start)
  3. Bot reply số Chat ID — copy và dán vào ô này
  ```
- Client-side disable "Save" button if missing for relevant role.

- [ ] **Step 2: Error handling**

Display API validation error in Vietnamese (should already be wired via existing error handling pattern).

- [ ] **Step 3: Add warning badge on list page**

In users table, rows where `user.role ∈ {sale, marketing} && !user.telegramChatId` → show `⚠ Chưa có Telegram` badge.

- [ ] **Step 4: Manual QA**

Run `pnpm dev`. Create a sale user without chatID → expect form error. Add chatID → save succeeds. Existing users missing chatID → badge visible in list.

- [ ] **Step 5: Commit**

```bash
git commit -m "feat(web): telegramChatId required for sale/marketing + missing badge"
```

---

### Task 29: Login banner for sale/marketing without chatId

**Files:**
- Modify: `apps/web/src/…` (dashboard layout or home page)

When authenticated user is sale/marketing AND `user.telegramChatId == null`, show a dismissible banner on main pages:
> "Yêu cầu admin bổ sung Telegram Chat ID để dùng bot — nhiều tính năng cần kết nối bot."

- [ ] **Step 1-3: Implement + commit**

```bash
git commit -m "feat(web): banner nudging users missing telegramChatId"
```

---

## Phase 10 — Deployment + manual QA + docs

### Task 30: Deployment script — setWebhook + setMyCommands

**Files:**
- Create: `apps/api/scripts/telegram-setup.ts` (or `.sh`)
- Modify: `apps/api/wrangler.toml` (add webhook secret binding if missing)

- [ ] **Step 1: Write script**

```ts
// apps/api/scripts/telegram-setup.ts
// Usage: TELEGRAM_BOT_TOKEN=... WEBHOOK_URL=... SECRET=... tsx scripts/telegram-setup.ts

const { TELEGRAM_BOT_TOKEN, WEBHOOK_URL, SECRET } = process.env;
if (!TELEGRAM_BOT_TOKEN || !WEBHOOK_URL || !SECRET) {
  console.error('Missing env: TELEGRAM_BOT_TOKEN, WEBHOOK_URL, SECRET');
  process.exit(1);
}

async function call(method: string, body: any) {
  const r = await fetch(`https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/${method}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const j = await r.json();
  console.log(method, j);
}

await call('setWebhook', { url: WEBHOOK_URL, secret_token: SECRET });
await call('setMyCommands', {
  commands: [
    { command: 'menu', description: 'Mở menu chính' },
    { command: 'mylead', description: 'Lead của tôi' },
    { command: 'newlead', description: 'Tạo lead mới (MKT)' },
    { command: 'report', description: 'Báo cáo' },
    { command: 'cancel', description: 'Hủy thao tác' },
    { command: 'help', description: 'Trợ giúp' },
  ],
});
```

Add to `apps/api/package.json` scripts:
```json
"scripts": {
  "telegram:setup": "tsx scripts/telegram-setup.ts"
}
```

- [ ] **Step 2: Document deployment in README or docs/**

Add `docs/superpowers/specs/2026-04-19-telegram-comprehensive-bot-design.md` already covers this; cross-reference it in the project root README under "Telegram Setup" section (1 paragraph).

- [ ] **Step 3: Add `TELEGRAM_WEBHOOK_SECRET` to Cloudflare**

Document: `wrangler secret put TELEGRAM_WEBHOOK_SECRET` (deployment instructions only — do NOT commit secret values).

- [ ] **Step 4: Commit**

```bash
git add apps/api/scripts/ apps/api/package.json
git commit -m "feat(telegram): deployment script for setWebhook + setMyCommands"
```

---

### Task 31: Manual QA checklist + end-to-end smoke

**Files:**
- Create: `docs/superpowers/specs/2026-04-19-telegram-bot-qa-checklist.md`

- [ ] **Step 1: Write checklist**

Create document with sections:

**Pre-flight**
- [ ] Migration applied in staging D1.
- [ ] `TELEGRAM_WEBHOOK_SECRET` set.
- [ ] `telegram:setup` ran successfully.

**Sale flow (as sale user)**
- [ ] Receive lead-assigned DM with 4 buttons.
- [ ] `/menu` returns role-aware buttons.
- [ ] `/mylead` → all 3 tabs load & paginate correctly.
- [ ] Lead detail buttons: accept → state transition, status change, priority change, note (text input), edit info (3 steps), close purchase (6 steps), mark lost with reason.
- [ ] Customer search by phone → correct summary.
- [ ] `/report` → personal stats match website figures.
- [ ] Leaderboard → correct ranking with 🎯 marker.

**Marketing flow**
- [ ] `/newlead` full 8-step flow creates lead correctly.
- [ ] Duplicate phone detection shows warning.
- [ ] Assigned sale receives DM.

**Admin / super_admin**
- [ ] `/menu` → "Mở CRM" URL button only; no action buttons.
- [ ] Escalation DM for hot-3d received with `[📋 Xem trong app]` URL button.

**Group**
- [ ] Branch group receives `🔔 Lead mới:` lines (no buttons).
- [ ] Celebration group message retained.

**Edge cases**
- [ ] `/cancel` during any flow clears session.
- [ ] Session TTL 30 phút: wait 30 min during flow → next text says "Mình không hiểu".
- [ ] Unknown chatId → hướng dẫn liaison admin.
- [ ] Inactive user's chatId → gets "Tài khoản đã bị vô hiệu hóa".
- [ ] Stale callback (lead re-assigned) → receives "Lead đã đổi trạng thái".

- [ ] **Step 2: Commit**

```bash
git add docs/superpowers/specs/2026-04-19-telegram-bot-qa-checklist.md
git commit -m "docs(telegram): manual QA checklist"
```

---

## Wrap-up

Upon completion of all tasks:

- [ ] All integration tests pass: `pnpm test`
- [ ] All typecheck passes: `pnpm typecheck`
- [ ] Lint passes: `pnpm lint`
- [ ] Format checked: `pnpm format:check`
- [ ] Manual QA checklist (Task 31) completed in staging before production deploy.
- [ ] Produce a deployment-ready commit series — one commit per task, easy to revert if needed.

**Post-deployment verification:**
- Test `/start` in production bot.
- Bind chatId for 1 test user and run all flows end-to-end.
- Monitor Cloudflare Workers logs for `[bot ...]` errors over 24h.
