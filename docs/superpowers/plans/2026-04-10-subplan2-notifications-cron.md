# Sub-plan 2: Notifications & Cron Automation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add Telegram notifications (DM + group) and automated cron jobs so that: Sales receive DM when assigned a lead, stale leads (24h no update / Hot 3d) trigger escalation alerts, daily/weekly/monthly reports are sent to CS groups + CEO group, and purchase celebrations are broadcast — all via the Telegram Bot API dispatched through a `notification_log` retry queue.

**Architecture:** A new `packages/telegram` package wraps the Telegram Bot API (`fetch()` to `api.telegram.org`). A new `apps/api/src/modules/notifications/` module manages `notification_log` (insert pending → dispatch via cron → mark sent/failed with retry). The existing event stubs in `leads/events.ts` are wired to insert real `notification_log` rows. Five Cloudflare Cron Triggers run the scheduled handler: `*/5` dispatch pending, `*/15` stale check, `0 1 * * *` daily 8h VN, `0 1 * * 1` weekly, `0 1 1 * *` monthly. A new `POST /auth/bind-telegram` endpoint + web UI page lets users self-service bind their Telegram chat_id.

**Tech Stack:** Existing stack (Hono + D1 + Drizzle + React + Vite) + Telegram Bot API via `fetch()`. No new libraries needed.

**Spec reference:** [`docs/superpowers/specs/2026-04-10-crm-vfvh-mvp-design.md`](../specs/2026-04-10-crm-vfvh-mvp-design.md) — Sections 5.1 (lead.assigned), 5.3 (stale cron), 5.4 (purchase celebration), 5.5 (daily report), 5.5bis (weekly/monthly), 5.7 (event summary), 7.1 (bind-telegram)

**Depends on:** Sub-plan 1 (`v0.1.0-subplan1`) — all tables, modules, and web UI already exist.

**Definition of Done:**
- [ ] Sale receives DM when MKT assigns them a lead (if sale has `telegram_chat_id`)
- [ ] Purchase celebration message sent to CS group + CEO group
- [ ] Cron `*/15` detects leads with `last_status_at < now - 24h` and inserts DM + group notifications
- [ ] Cron `*/15` detects `priority='hot'` leads with `last_status_at < now - 3d` and escalates to admin DM + group
- [ ] Cron `*/5` dispatches pending notifications via Telegram Bot API with retry (max 3 attempts)
- [ ] Cron `0 1 * * *` (8h VN) sends daily report to each CS group + CEO group
- [ ] Cron `0 1 * * 1` sends weekly report
- [ ] Cron `0 1 1 * *` sends monthly report
- [ ] User can bind Telegram via `/auth/bind-telegram` endpoint + web UI page
- [ ] Dedup: same lead not alerted twice within 24h for same alert type
- [ ] All new code has integration tests
- [ ] `pnpm test` passes (all existing 69 tests + new ones)
- [ ] Tagged `v0.2.0-subplan2`

---

## File Structure (created/modified by this plan)

```
crm-vfvh/
├── packages/
│   └── telegram/                          # NEW package
│       ├── package.json
│       ├── tsconfig.json
│       └── src/
│           ├── index.ts                   # exports client + templates
│           ├── client.ts                  # sendMessage(chatId, text, token)
│           └── templates.ts               # formatLeadAssigned, formatStale24h, etc.
├── apps/
│   ├── api/
│   │   ├── wrangler.toml                  # MODIFY: add cron triggers + TELEGRAM vars
│   │   └── src/
│   │       ├── env.ts                     # MODIFY: add TELEGRAM_BOT_TOKEN
│   │       ├── index.ts                   # MODIFY: add scheduled handler
│   │       ├── modules/
│   │       │   ├── notifications/         # NEW module
│   │       │   │   ├── repo.ts            # insertNotification, getPending, markSent/Failed
│   │       │   │   ├── service.ts         # dispatchPending, checkStaleLeads, checkHotLeads
│   │       │   │   └── reports.ts         # sendDailyReports, sendWeeklyReports, sendMonthlyReports
│   │       │   ├── leads/
│   │       │   │   └── events.ts          # MODIFY: wire stubs → real notification inserts
│   │       │   └── auth/
│   │       │       └── routes.ts          # MODIFY: add POST /bind-telegram
│   │       ├── scheduled.ts               # NEW: cron router (reads event.cron, dispatches handler)
│   │       └── __tests__/
│   │           └── integration/
│   │               ├── notifications.test.ts  # NEW
│   │               ├── stale-cron.test.ts     # NEW
│   │               └── bind-telegram.test.ts  # NEW
│   └── web/
│       └── src/
│           ├── pages/
│           │   └── BindTelegramPage.tsx    # NEW
│           ├── router.tsx                  # MODIFY: add /bind-telegram route
│           └── components/layout/
│               └── Sidebar.tsx             # MODIFY: add Telegram link in avatar menu or sidebar
```

---

## Phase 0 — Telegram Package (tasks 0.1–0.4)

### Task 0.1: Create telegram package skeleton

**Files:**
- Create: `packages/telegram/package.json`
- Create: `packages/telegram/tsconfig.json`
- Create: `packages/telegram/src/index.ts`

- [ ] **Step 1: package.json**

```json
{
  "name": "@crm/telegram",
  "version": "0.1.0",
  "private": true,
  "type": "module",
  "main": "./src/index.ts",
  "exports": {
    ".": "./src/index.ts",
    "./client": "./src/client.ts",
    "./templates": "./src/templates.ts"
  },
  "scripts": {
    "typecheck": "tsc --noEmit",
    "test": "vitest run",
    "lint": "eslint src --ext .ts"
  },
  "dependencies": {},
  "devDependencies": {
    "vitest": "2.1.2",
    "typescript": "5.6.2"
  }
}
```

- [ ] **Step 2: tsconfig.json**

```json
{
  "extends": "../../tsconfig.base.json",
  "compilerOptions": {
    "noEmit": true
  },
  "include": ["src/**/*"],
  "exclude": ["node_modules"]
}
```

- [ ] **Step 3:** `pnpm install`

### Task 0.2: TDD — Telegram client (failing test first)

**Files:**
- Create: `packages/telegram/src/client.test.ts`

- [ ] **Step 1: Write test**

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sendTelegramMessage, type TelegramResult } from './client.js';

const mockFetch = vi.fn();

describe('sendTelegramMessage', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', mockFetch);
    mockFetch.mockReset();
  });

  it('sends message and returns success', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: true, result: { message_id: 1 } }),
    });
    const result = await sendTelegramMessage('123', 'hello', 'bot-token');
    expect(result.ok).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'https://api.telegram.org/botbot-token/sendMessage',
      expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: '123', text: 'hello', parse_mode: 'HTML' }),
      }),
    );
  });

  it('returns error when Telegram API responds with ok:false', async () => {
    mockFetch.mockResolvedValue({
      ok: true,
      json: async () => ({ ok: false, description: 'Bad Request: chat not found' }),
    });
    const result = await sendTelegramMessage('999', 'hello', 'bot-token');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('chat not found');
  });

  it('returns error on network failure', async () => {
    mockFetch.mockRejectedValue(new Error('Network timeout'));
    const result = await sendTelegramMessage('123', 'hello', 'bot-token');
    expect(result.ok).toBe(false);
    expect(result.error).toContain('Network timeout');
  });
});
```

- [ ] **Step 2: Run — should fail** (module missing)

### Task 0.3: Implement Telegram client

**Files:**
- Create: `packages/telegram/src/client.ts`

- [ ] **Step 1:**

```ts
export interface TelegramResult {
  ok: boolean;
  error?: string;
}

/**
 * Send a text message via Telegram Bot API.
 * Uses HTML parse_mode for basic formatting (<b>, <i>, <code>).
 */
export async function sendTelegramMessage(
  chatId: string,
  text: string,
  botToken: string,
): Promise<TelegramResult> {
  try {
    const url = `https://api.telegram.org/bot${botToken}/sendMessage`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'HTML',
      }),
    });
    const body = (await res.json()) as { ok: boolean; description?: string };
    if (!body.ok) {
      return { ok: false, error: body.description ?? 'Unknown Telegram error' };
    }
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : 'Unknown error' };
  }
}
```

- [ ] **Step 2: Run tests — should pass**

Run: `pnpm --filter @crm/telegram test`

### Task 0.4: Message templates

**Files:**
- Create: `packages/telegram/src/templates.ts`
- Create: `packages/telegram/src/index.ts`

- [ ] **Step 1: templates.ts**

```ts
/**
 * All Telegram message templates for the CRM.
 * Uses HTML parse_mode: <b>bold</b>, <i>italic</i>, <code>monospace</code>.
 * No markdown — Telegram HTML is simpler and more predictable.
 */

export interface LeadInfo {
  customerName: string;
  customerPhone: string;
  customerArea: string | null;
  sourceId: string | null;
  priority: string;
  vehicleNames: string[];
}

export interface SaleInfo {
  displayName: string;
}

const PRIORITY_EMOJI: Record<string, string> = {
  hot: '🔴',
  warm: '🟡',
  cold: '🔵',
};

const PRIORITY_LABEL: Record<string, string> = {
  hot: 'Nóng',
  warm: 'Ấm',
  cold: 'Lạnh',
};

function leadBlock(lead: LeadInfo, appUrl?: string, leadId?: string): string {
  const lines = [
    `👤 ${lead.customerName}`,
    `📱 ${lead.customerPhone}`,
  ];
  if (lead.customerArea) lines.push(`📍 ${lead.customerArea}`);
  if (lead.sourceId) lines.push(`🏷 Nguồn: ${lead.sourceId}`);
  if (lead.vehicleNames.length > 0) lines.push(`🏍 Quan tâm: ${lead.vehicleNames.join(', ')}`);
  lines.push(`${PRIORITY_EMOJI[lead.priority] ?? '🟡'} Ưu tiên: ${PRIORITY_LABEL[lead.priority] ?? lead.priority}`);
  if (appUrl && leadId) {
    lines.push(`\n👉 <a href="${appUrl}/leads?open=${leadId}">Mở trong app</a>`);
  }
  return lines.join('\n');
}

export function formatLeadAssigned(sale: SaleInfo, lead: LeadInfo, appUrl?: string, leadId?: string): string {
  return `🔔 <b>Lead mới được giao cho bạn</b>\n\n${leadBlock(lead, appUrl, leadId)}`;
}

export function formatStale24h(sale: SaleInfo, lead: LeadInfo, daysSinceUpdate: number): string {
  return `⏰ <b>Lead quá ${daysSinceUpdate} ngày chưa cập nhật</b>\n\nSale: ${sale.displayName}\n${leadBlock(lead)}\n\n⚠️ Vui lòng cập nhật trạng thái!`;
}

export function formatStale24hGroup(sale: SaleInfo, lead: LeadInfo, daysSinceUpdate: number): string {
  return `⏰ Lead quá ${daysSinceUpdate} ngày chưa update\nSale: <b>${sale.displayName}</b>\n👤 ${lead.customerName} (${lead.customerPhone})`;
}

export function formatHot3d(sale: SaleInfo, lead: LeadInfo, daysSinceUpdate: number): string {
  return `🔴 <b>Lead NÓNG tồn ${daysSinceUpdate} ngày!</b>\n\nSale: ${sale.displayName}\n${leadBlock(lead)}\n\n🚨 Cần hành động ngay!`;
}

export function formatHot3dAdmin(sale: SaleInfo, lead: LeadInfo, daysSinceUpdate: number): string {
  return `🔴 <b>ESCALATE: Lead Nóng tồn ${daysSinceUpdate} ngày</b>\n\nSale: ${sale.displayName}\n${leadBlock(lead)}\n\nAdmin vui lòng kiểm tra.`;
}

export function formatPurchaseCelebration(
  sale: SaleInfo,
  lead: LeadInfo,
  vehicleName: string,
  color: string | null,
  salePrice: number,
  paymentMethod: string,
  branchTotalMonth: number,
): string {
  const priceStr = new Intl.NumberFormat('vi-VN').format(salePrice) + 'đ';
  const method = paymentMethod === 'installment' ? 'Trả góp' : 'Tiền mặt';
  return [
    `🎉 <b>CHỐT XE THÀNH CÔNG!</b>`,
    ``,
    `🏆 Sale: ${sale.displayName}`,
    `👤 Khách: ${lead.customerName} (${lead.customerPhone})`,
    `🏍 Xe: ${vehicleName}${color ? ` - ${color}` : ''}`,
    `💰 Giá: ${priceStr} (${method})`,
    ``,
    `🔥 Tổng xe chốt tháng này: ${branchTotalMonth}`,
  ].join('\n');
}

export interface DailyReportData {
  branchName: string;
  date: string;
  newLeadsYesterday: number;
  closedYesterday: number;
  acceptedOfNew: string; // "7/8"
  hotUnresolved: number;
  stale24h: number;
  uncontacted: number;
}

export function formatDailyReport(data: DailyReportData): string {
  return [
    `📊 <b>BÁO CÁO NGÀY — ${data.branchName}</b>`,
    `📅 ${data.date}`,
    ``,
    `<b>HÔM QUA:</b>`,
    `✅ Chốt: ${data.closedYesterday} xe`,
    `📥 Lead mới: ${data.newLeadsYesterday}`,
    `📞 Đã tiếp nhận: ${data.acceptedOfNew}`,
    ``,
    `<b>TỒN ĐỌNG:</b>`,
    `🔴 Lead Nóng chưa chốt: ${data.hotUnresolved}`,
    `⏰ Lead quá 24h không update: ${data.stale24h}`,
    `⚠️ Lead chưa tiếp nhận: ${data.uncontacted}`,
  ].join('\n');
}

export interface CeoDailyReportData {
  date: string;
  totalNew: number;
  totalClosed: number;
  closeRate: string; // "5.5%"
  topSales: Array<{ name: string; closed: number }>;
  worstBranch: { name: string; staleCount: number } | null;
}

export function formatCeoDailyReport(data: CeoDailyReportData): string {
  const topLines = data.topSales.slice(0, 3).map((s, i) => `  ${i + 1}. ${s.name}: ${s.closed} xe`).join('\n');
  const worst = data.worstBranch ? `\n⚠️ ${data.worstBranch.name}: ${data.worstBranch.staleCount} lead rơi` : '';
  return [
    `📊 <b>BÁO CÁO NGÀY TOÀN HỆ THỐNG</b>`,
    `📅 ${data.date}`,
    ``,
    `📥 Lead mới: ${data.totalNew}`,
    `✅ Chốt: ${data.totalClosed} | Tỉ lệ: ${data.closeRate}`,
    ``,
    `🏆 <b>Top Sale:</b>`,
    topLines,
    worst,
  ].join('\n');
}

export interface WeeklyReportData {
  branchName: string;
  weekRange: string; // "07/04 - 13/04"
  totalLeads: number;
  totalClosed: number;
  closeRate: string;
  prevCloseRate: string;
  topSales: Array<{ name: string; closed: number; rate: string }>;
  hotRemaining: number;
  staleRemaining: number;
}

export function formatWeeklyReport(data: WeeklyReportData): string {
  const topLines = data.topSales.slice(0, 3).map((s, i) =>
    `  ${i + 1}. ${s.name}: ${s.closed} xe (${s.rate})`
  ).join('\n');
  return [
    `📊 <b>BÁO CÁO TUẦN — ${data.branchName}</b>`,
    `📅 ${data.weekRange}`,
    ``,
    `📥 Lead mới: ${data.totalLeads}`,
    `✅ Chốt: ${data.totalClosed} | Tỉ lệ: ${data.closeRate} (tuần trước: ${data.prevCloseRate})`,
    ``,
    `🏆 <b>Top Sale:</b>`,
    topLines,
    ``,
    `🔴 Lead Nóng tồn: ${data.hotRemaining}`,
    `⏰ Lead rơi >24h: ${data.staleRemaining}`,
  ].join('\n');
}

export interface MonthlyReportData {
  monthYear: string;
  totalLeads: number;
  totalClosed: number;
  closeRate: string;
  prevCloseRate: string;
  branchBreakdown: Array<{ name: string; leads: number; closed: number; rate: string }>;
  topSales: Array<{ name: string; closed: number }>;
  topSource: { name: string; count: number; rate: string } | null;
}

export function formatMonthlyReport(data: MonthlyReportData): string {
  const branches = data.branchBreakdown.map(b =>
    `  ${b.name}: ${b.leads} lead, ${b.closed} chốt (${b.rate})`
  ).join('\n');
  const topLines = data.topSales.slice(0, 5).map((s, i) =>
    `  ${i + 1}. ${s.name}: ${s.closed} xe`
  ).join('\n');
  const source = data.topSource ? `\n📈 Nguồn hiệu quả nhất: ${data.topSource.name} (${data.topSource.count} lead, chốt ${data.topSource.rate})` : '';
  return [
    `📊 <b>BÁO CÁO THÁNG ${data.monthYear}</b>`,
    ``,
    `📥 Tổng lead: ${data.totalLeads}`,
    `✅ Chốt: ${data.totalClosed} | Tỉ lệ: ${data.closeRate} (tháng trước: ${data.prevCloseRate})`,
    ``,
    `🏢 <b>Theo cơ sở:</b>`,
    branches,
    ``,
    `🏆 <b>Top Sale:</b>`,
    topLines,
    source,
  ].join('\n');
}
```

- [ ] **Step 2: index.ts**

```ts
export { sendTelegramMessage, type TelegramResult } from './client.js';
export * from './templates.js';
```

- [ ] **Step 3: Typecheck + run tests**

Run: `pnpm --filter @crm/telegram typecheck && pnpm --filter @crm/telegram test`

- [ ] **Step 4: Commit**

```bash
git add packages/telegram/ pnpm-lock.yaml
git commit -m "feat(telegram): Telegram Bot API client + message templates"
```

---

## Phase 1 — Notifications Module (tasks 1.1–1.6)

### Task 1.1: Update env.ts bindings

**Files:**
- Modify: `apps/api/src/env.ts`

- [ ] **Step 1:** Add `TELEGRAM_BOT_TOKEN` to `CloudflareBindings`:

```ts
export interface CloudflareBindings {
  DB: D1Database;
  ENVIRONMENT: 'development' | 'staging' | 'production' | 'test';
  JWT_SECRET: string;
  TELEGRAM_BOT_TOKEN: string;
  APP_URL: string; // e.g. 'https://crm.vfvh.vn' or 'http://localhost:5173'
}
```

- [ ] **Step 2:** Update `apps/api/wrangler.toml` — add vars + cron triggers:

```toml
[vars]
ENVIRONMENT = "development"
APP_URL = "http://localhost:5173"

[triggers]
crons = [
  "*/5 * * * *",
  "*/15 * * * *",
  "0 1 * * *",
  "0 1 * * 1",
  "0 1 1 * *"
]
```

Also add to vitest.config.ts bindings:
```ts
TELEGRAM_BOT_TOKEN: 'test-telegram-token',
APP_URL: 'http://test.local',
```

- [ ] **Step 3:** Add `@crm/telegram` as dependency of `@crm/api` in `apps/api/package.json`:

```json
"@crm/telegram": "workspace:*"
```

Run `pnpm install`.

### Task 1.2: Notifications repo

**Files:**
- Create: `apps/api/src/modules/notifications/repo.ts`

- [ ] **Step 1:**

```ts
import { and, eq, lt, lte, sql } from 'drizzle-orm';
import { notificationLog } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { newId } from '@crm/shared/utils/ulid';

export interface InsertNotification {
  type: string;
  targetChatId: string;
  targetUserId?: string | null;
  relatedLeadId?: string | null;
  payload: string;
  scheduledAt?: number;
}

export function createNotificationsRepo(db: AppDb) {
  return {
    async insert(noti: InsertNotification): Promise<string> {
      const id = newId();
      const now = Date.now();
      await db.insert(notificationLog).values({
        id,
        type: noti.type,
        targetChatId: noti.targetChatId,
        targetUserId: noti.targetUserId ?? null,
        relatedLeadId: noti.relatedLeadId ?? null,
        payload: noti.payload,
        status: 'pending',
        attempts: 0,
        lastError: null,
        scheduledAt: noti.scheduledAt ?? now,
        sentAt: null,
        createdAt: now,
      });
      return id;
    },

    async getPending(limit = 50) {
      const now = Date.now();
      return db
        .select()
        .from(notificationLog)
        .where(
          and(
            eq(notificationLog.status, 'pending'),
            lt(notificationLog.attempts, 3),
            lte(notificationLog.scheduledAt, now),
          ),
        )
        .limit(limit);
    },

    async markSent(id: string): Promise<void> {
      await db
        .update(notificationLog)
        .set({ status: 'sent', sentAt: Date.now(), attempts: sql`${notificationLog.attempts} + 1` })
        .where(eq(notificationLog.id, id));
    },

    async markFailed(id: string, error: string): Promise<void> {
      const row = await db.query.notificationLog.findFirst({ where: eq(notificationLog.id, id) });
      const newAttempts = (row?.attempts ?? 0) + 1;
      const newStatus = newAttempts >= 3 ? 'failed' : 'pending';
      await db
        .update(notificationLog)
        .set({ status: newStatus, attempts: newAttempts, lastError: error })
        .where(eq(notificationLog.id, id));
    },

    /**
     * Check if a notification of the given type for the given lead was already created
     * within the last `windowMs` milliseconds. Used for dedup (max 1 alert per 24h per lead per type).
     */
    async existsRecent(type: string, relatedLeadId: string, windowMs: number): Promise<boolean> {
      const cutoff = Date.now() - windowMs;
      const row = await db.query.notificationLog.findFirst({
        where: and(
          eq(notificationLog.type, type),
          eq(notificationLog.relatedLeadId, relatedLeadId),
          sql`${notificationLog.createdAt} > ${cutoff}`,
        ),
      });
      return !!row;
    },
  };
}

export type NotificationsRepo = ReturnType<typeof createNotificationsRepo>;
```

### Task 1.3: Notification dispatch service

**Files:**
- Create: `apps/api/src/modules/notifications/service.ts`

- [ ] **Step 1:**

```ts
import { sendTelegramMessage } from '@crm/telegram/client';
import type { NotificationsRepo } from './repo.js';

export interface DispatchDeps {
  repo: NotificationsRepo;
  botToken: string;
}

/**
 * Process pending notifications: fetch up to 50, send each via Telegram,
 * mark sent or failed. Called by cron */5.
 */
export async function dispatchPendingNotifications(deps: DispatchDeps): Promise<{
  sent: number;
  failed: number;
}> {
  const pending = await deps.repo.getPending(50);
  let sent = 0;
  let failed = 0;

  for (const noti of pending) {
    const result = await sendTelegramMessage(noti.targetChatId, noti.payload, deps.botToken);
    if (result.ok) {
      await deps.repo.markSent(noti.id);
      sent++;
    } else {
      await deps.repo.markFailed(noti.id, result.error ?? 'Unknown');
      failed++;
    }
  }

  return { sent, failed };
}
```

### Task 1.4: Integration test — notification insert + dispatch

**Files:**
- Create: `apps/api/src/__tests__/integration/notifications.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { createNotificationsRepo } from '../../modules/notifications/repo.js';
import { dispatchPendingNotifications } from '../../modules/notifications/service.js';
import { notificationLog } from '@crm/db';
import { eq } from 'drizzle-orm';

// Mock the telegram client
vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

import { sendTelegramMessage } from '@crm/telegram/client';

describe('notifications', () => {
  it('inserts a pending notification', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    const id = await repo.insert({
      type: 'lead_assigned',
      targetChatId: '12345',
      targetUserId: 'u1',
      relatedLeadId: 'l1',
      payload: 'Test message',
    });
    expect(id).toBeTruthy();
    const pending = await repo.getPending();
    expect(pending.some((n) => n.id === id)).toBe(true);
  });

  it('dispatches pending and marks sent', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    await repo.insert({
      type: 'lead_assigned',
      targetChatId: '12345',
      payload: 'Hello',
    });

    (sendTelegramMessage as any).mockResolvedValue({ ok: true });
    const result = await dispatchPendingNotifications({ repo, botToken: 'test-token' });
    expect(result.sent).toBe(1);
    expect(result.failed).toBe(0);

    const remaining = await repo.getPending();
    expect(remaining).toHaveLength(0);
  });

  it('marks failed after 3 attempts', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    const id = await repo.insert({
      type: 'test_fail',
      targetChatId: '999',
      payload: 'Fail test',
    });

    (sendTelegramMessage as any).mockResolvedValue({ ok: false, error: 'chat not found' });

    // 3 dispatch rounds
    for (let i = 0; i < 3; i++) {
      await dispatchPendingNotifications({ repo, botToken: 'test-token' });
    }

    const row = await db.query.notificationLog.findFirst({ where: eq(notificationLog.id, id) });
    expect(row?.status).toBe('failed');
    expect(row?.attempts).toBe(3);
  });

  it('dedup: existsRecent returns true within window', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createNotificationsRepo(db);
    await repo.insert({
      type: 'lead_stale_24h',
      targetChatId: '12345',
      relatedLeadId: 'lead-abc',
      payload: 'Stale',
    });

    const exists = await repo.existsRecent('lead_stale_24h', 'lead-abc', 24 * 60 * 60 * 1000);
    expect(exists).toBe(true);

    const notExists = await repo.existsRecent('lead_stale_24h', 'lead-other', 24 * 60 * 60 * 1000);
    expect(notExists).toBe(false);
  });
});
```

- [ ] **Step 2: Run tests**

Run: `pnpm --filter @crm/api test -- notifications.test.ts`

### Task 1.5: Commit notifications module

```bash
git add apps/api/ packages/telegram/ pnpm-lock.yaml
git commit -m "feat(api): notifications module with insert/dispatch/retry + telegram client"
```

---

## Phase 2 — Wire Events + Stale Check (tasks 2.1–2.6)

### Task 2.1: Wire events.ts (lead.assigned + lead.purchased)

**Files:**
- Modify: `apps/api/src/modules/leads/events.ts`

- [ ] **Step 1:** Replace the entire file:

```ts
import type { AppDb } from '../../lib/db.js';
import type { LeadRow } from '@crm/db';
import { createNotificationsRepo } from '../notifications/repo.js';
import { users, branches, customers, leads, leadPurchases, vehicleModels } from '@crm/db';
import { eq, and, sql } from 'drizzle-orm';
import {
  formatLeadAssigned,
  formatPurchaseCelebration,
  type LeadInfo,
  type SaleInfo,
} from '@crm/telegram/templates';

export interface LeadEventContext {
  db: AppDb;
  actorId: string;
  appUrl?: string;
}

async function buildLeadInfo(db: AppDb, lead: LeadRow): Promise<LeadInfo> {
  const customer = await db.query.customers.findFirst({ where: eq(customers.id, lead.customerId) });
  return {
    customerName: customer?.fullName ?? 'Chưa có tên',
    customerPhone: customer?.phone ?? '',
    customerArea: customer?.area ?? null,
    sourceId: lead.sourceId,
    priority: lead.priority,
    vehicleNames: [], // simplified for now
  };
}

async function buildSaleInfo(db: AppDb, userId: string): Promise<SaleInfo | null> {
  const user = await db.query.users.findFirst({ where: eq(users.id, userId) });
  if (!user) return null;
  return { displayName: user.displayName };
}

export async function emitLeadAssigned(
  ctx: LeadEventContext,
  lead: LeadRow,
  assignedToUserId: string,
): Promise<void> {
  const sale = await ctx.db.query.users.findFirst({ where: eq(users.id, assignedToUserId) });
  if (!sale?.telegramChatId) return; // Sale hasn't bound Telegram

  const leadInfo = await buildLeadInfo(ctx.db, lead);
  const saleInfo: SaleInfo = { displayName: sale.displayName };
  const text = formatLeadAssigned(saleInfo, leadInfo, ctx.appUrl, lead.id);

  const repo = createNotificationsRepo(ctx.db);
  await repo.insert({
    type: 'lead_assigned',
    targetChatId: sale.telegramChatId,
    targetUserId: assignedToUserId,
    relatedLeadId: lead.id,
    payload: text,
  });
}

export async function emitLeadPurchased(ctx: LeadEventContext, lead: LeadRow): Promise<void> {
  const repo = createNotificationsRepo(ctx.db);
  const sale = lead.assignedSaleId
    ? await ctx.db.query.users.findFirst({ where: eq(users.id, lead.assignedSaleId) })
    : null;
  const saleInfo: SaleInfo = { displayName: sale?.displayName ?? 'Unknown' };
  const leadInfo = await buildLeadInfo(ctx.db, lead);

  // Get purchase details
  const purchase = await ctx.db.query.leadPurchases.findFirst({ where: eq(leadPurchases.leadId, lead.id) });
  const vehicle = purchase
    ? await ctx.db.query.vehicleModels.findFirst({ where: eq(vehicleModels.id, purchase.vehicleModelId) })
    : null;

  // Count branch total month
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const branchTotal = lead.branchId
    ? (
        await ctx.db
          .select({ c: sql<number>`COUNT(*)` })
          .from(leads)
          .where(
            and(
              eq(leads.branchId, lead.branchId),
              eq(leads.status, 'purchased'),
              sql`${leads.closedAt} >= ${monthStart}`,
            ),
          )
      )[0]?.c ?? 0
    : 0;

  const text = formatPurchaseCelebration(
    saleInfo,
    leadInfo,
    vehicle?.name ?? 'Không rõ',
    purchase?.color ?? null,
    purchase?.salePrice ?? 0,
    purchase?.paymentMethod ?? 'cash',
    Number(branchTotal),
  );

  // Send to CS group
  if (lead.branchId) {
    const branch = await ctx.db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
    if (branch?.telegramGroupId) {
      await repo.insert({
        type: 'purchase_celebration_cs',
        targetChatId: branch.telegramGroupId,
        relatedLeadId: lead.id,
        payload: text,
      });
    }
  }

  // Send to CEO group
  const ceoGroupSetting = await ctx.db.query.systemSettings.findFirst({
    where: eq(
      (await import('@crm/db')).systemSettings.key,
      'ceo_group_chat_id',
    ),
  });
  if (ceoGroupSetting?.value) {
    await repo.insert({
      type: 'purchase_celebration_ceo',
      targetChatId: ceoGroupSetting.value,
      relatedLeadId: lead.id,
      payload: text,
    });
  }
}

export async function emitLeadMerged(
  _ctx: LeadEventContext,
  _primaryLead: LeadRow,
  _mergedLeadIds: string[],
): Promise<void> {
  // No notification for merge in MVP
}
```

**Important:** The leads service already calls these functions at the right places. By replacing the no-op stubs with real implementations, notifications start flowing automatically. No service.ts changes needed.

### Task 2.2: Pass appUrl to events

**Files:**
- Modify: `apps/api/src/modules/leads/routes.ts`

- [ ] **Step 1:** In the `deps(c)` function, the leads service gets `deps.db`. We need to also pass `appUrl` through to events. Find the `deps(c)` function in routes.ts and ensure LeadEventContext has `appUrl`:

In `leads/service.ts`, the events are called with `const ctx: LeadEventContext = { db: deps.db, actorId: actor.id };`. We need to add `appUrl`:

Modify `apps/api/src/modules/leads/service.ts` — find the two places where `LeadEventContext` is created and add `appUrl`:

```ts
// In createLeadService:
const ctx: LeadEventContext = { db: deps.db, actorId: actor.id, appUrl: deps.appUrl };

// In closePurchaseService:
const ctx: LeadEventContext = { db: deps.db, actorId: actor.id, appUrl: deps.appUrl };

// In assignLeadService:
const ctx: LeadEventContext = { db: deps.db, actorId: actor.id, appUrl: deps.appUrl };
```

And update `LeadsServiceDeps`:
```ts
export interface LeadsServiceDeps {
  db: AppDb;
  leadsRepo: LeadsRepo;
  customersRepo: CustomersRepo;
  usersRepo: UsersRepo;
  appUrl?: string;
}
```

And in `apps/api/src/modules/leads/routes.ts`, update `deps(c)`:
```ts
function deps(c: { env: CloudflareBindings }) {
  const db = createDb(c.env.DB);
  return {
    db,
    leadsRepo: createLeadsRepo(db),
    customersRepo: createCustomersRepo(db),
    usersRepo: createUsersRepo(db),
    appUrl: c.env.APP_URL,
  };
}
```

### Task 2.3: Stale lead check service

**Files:**
- Create: `apps/api/src/modules/notifications/stale.ts`

- [ ] **Step 1:**

```ts
import { and, eq, lt, sql, notInArray } from 'drizzle-orm';
import { leads, users, branches, customers } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { createNotificationsRepo } from './repo.js';
import { DAY_MS } from '../../lib/time.js';
import { formatStale24h, formatStale24hGroup, formatHot3d, formatHot3dAdmin } from '@crm/telegram/templates';
import type { LeadInfo, SaleInfo } from '@crm/telegram/templates';

const TERMINAL_STATUSES = ['purchased', 'lost'];
const HOT_EXCLUDED_STATUSES = ['purchased', 'lost', 'closing', 'deposit', 'installment'];

async function buildLeadInfo(db: AppDb, lead: typeof leads.$inferSelect): Promise<LeadInfo> {
  const customer = await db.query.customers.findFirst({ where: eq(customers.id, lead.customerId) });
  return {
    customerName: customer?.fullName ?? 'Chưa có tên',
    customerPhone: customer?.phone ?? '',
    customerArea: customer?.area ?? null,
    sourceId: lead.sourceId,
    priority: lead.priority,
    vehicleNames: [],
  };
}

/**
 * Check for leads that haven't been updated in 24h+ and insert notifications.
 * Dedup: skip if a lead_stale_24h notification was already created within the last 24h for that lead.
 */
export async function checkStaleLeads(db: AppDb): Promise<{ alerted: number }> {
  const repo = createNotificationsRepo(db);
  const cutoff = Date.now() - DAY_MS;

  const staleLeads = await db
    .select()
    .from(leads)
    .where(
      and(
        notInArray(leads.status, TERMINAL_STATUSES),
        lt(leads.lastStatusAt, cutoff),
        sql`${leads.assignedSaleId} IS NOT NULL`,
      ),
    );

  let alerted = 0;

  for (const lead of staleLeads) {
    // Dedup
    const exists = await repo.existsRecent('lead_stale_24h', lead.id, DAY_MS);
    if (exists) continue;

    const sale = await db.query.users.findFirst({ where: eq(users.id, lead.assignedSaleId!) });
    if (!sale) continue;

    const saleInfo: SaleInfo = { displayName: sale.displayName };
    const leadInfo = await buildLeadInfo(db, lead);
    const days = Math.floor((Date.now() - lead.lastStatusAt) / DAY_MS);

    // DM Sale
    if (sale.telegramChatId) {
      await repo.insert({
        type: 'lead_stale_24h',
        targetChatId: sale.telegramChatId,
        targetUserId: sale.id,
        relatedLeadId: lead.id,
        payload: formatStale24h(saleInfo, leadInfo, days),
      });
    }

    // Group CS
    if (lead.branchId) {
      const branch = await db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
      if (branch?.telegramGroupId) {
        await repo.insert({
          type: 'lead_stale_24h_group',
          targetChatId: branch.telegramGroupId,
          relatedLeadId: lead.id,
          payload: formatStale24hGroup(saleInfo, leadInfo, days),
        });
      }
    }

    alerted++;
  }

  return { alerted };
}

/**
 * Check for Hot leads that haven't had activity in 3+ days.
 * Escalates to: DM Sale + DM Admin + Group CS.
 */
export async function checkHotLeads(db: AppDb): Promise<{ alerted: number }> {
  const repo = createNotificationsRepo(db);
  const cutoff = Date.now() - 3 * DAY_MS;

  const hotLeads = await db
    .select()
    .from(leads)
    .where(
      and(
        eq(leads.priority, 'hot'),
        notInArray(leads.status, HOT_EXCLUDED_STATUSES),
        lt(leads.lastStatusAt, cutoff),
        sql`${leads.assignedSaleId} IS NOT NULL`,
      ),
    );

  let alerted = 0;

  for (const lead of hotLeads) {
    const exists = await repo.existsRecent('lead_hot_3d', lead.id, DAY_MS);
    if (exists) continue;

    const sale = await db.query.users.findFirst({ where: eq(users.id, lead.assignedSaleId!) });
    if (!sale) continue;

    const saleInfo: SaleInfo = { displayName: sale.displayName };
    const leadInfo = await buildLeadInfo(db, lead);
    const days = Math.floor((Date.now() - lead.lastStatusAt) / DAY_MS);

    // DM Sale
    if (sale.telegramChatId) {
      await repo.insert({
        type: 'lead_hot_3d',
        targetChatId: sale.telegramChatId,
        targetUserId: sale.id,
        relatedLeadId: lead.id,
        payload: formatHot3d(saleInfo, leadInfo, days),
      });
    }

    // DM Admin of the branch
    if (lead.branchId) {
      const admins = await db
        .select()
        .from(users)
        .where(and(eq(users.role, 'admin'), eq(users.branchId, lead.branchId), eq(users.active, true)));
      for (const admin of admins) {
        if (admin.telegramChatId) {
          await repo.insert({
            type: 'lead_hot_3d_admin',
            targetChatId: admin.telegramChatId,
            targetUserId: admin.id,
            relatedLeadId: lead.id,
            payload: formatHot3dAdmin(saleInfo, leadInfo, days),
          });
        }
      }

      // Group CS
      const branch = await db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
      if (branch?.telegramGroupId) {
        await repo.insert({
          type: 'lead_hot_3d_group',
          targetChatId: branch.telegramGroupId,
          relatedLeadId: lead.id,
          payload: formatHot3d(saleInfo, leadInfo, days),
        });
      }
    }

    alerted++;
  }

  return { alerted };
}
```

### Task 2.4: Stale check integration test

**Files:**
- Create: `apps/api/src/__tests__/integration/stale-cron.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect, vi } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { leads, notificationLog } from '@crm/db';
import { eq, sql } from 'drizzle-orm';
import { checkStaleLeads, checkHotLeads } from '../../modules/notifications/stale.js';
import { DAY_MS } from '../../lib/time.js';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

describe('stale lead check', () => {
  it('detects lead with lastStatusAt > 24h and inserts notification', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    // Make the seeded lead stale (lastStatusAt = 3 days ago)
    await db
      .update(leads)
      .set({ lastStatusAt: Date.now() - 3 * DAY_MS })
      .where(eq(leads.id, seeds.leadIds[0]!));

    // Give the sale a telegram chat id
    const { users } = await import('@crm/db');
    await db
      .update(users)
      .set({ telegramChatId: '111222333' })
      .where(eq(users.id, seeds.saleCs1A.id));

    const result = await checkStaleLeads(db);
    expect(result.alerted).toBe(1);

    // Check notification was created
    const notis = await db.select().from(notificationLog);
    const staleNoti = notis.find((n) => n.type === 'lead_stale_24h');
    expect(staleNoti).toBeDefined();
    expect(staleNoti?.targetChatId).toBe('111222333');
    expect(staleNoti?.relatedLeadId).toBe(seeds.leadIds[0]!);
  });

  it('dedup: does not alert same lead twice within 24h', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    await db
      .update(leads)
      .set({ lastStatusAt: Date.now() - 3 * DAY_MS })
      .where(eq(leads.id, seeds.leadIds[0]!));

    const { users } = await import('@crm/db');
    await db
      .update(users)
      .set({ telegramChatId: '111222333' })
      .where(eq(users.id, seeds.saleCs1A.id));

    await checkStaleLeads(db);
    const r2 = await checkStaleLeads(db);
    expect(r2.alerted).toBe(0); // already alerted
  });

  it('checkHotLeads detects hot lead > 3 days and escalates to admin', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    // Seeded lead is already priority='hot' and status='considering'
    await db
      .update(leads)
      .set({ lastStatusAt: Date.now() - 4 * DAY_MS })
      .where(eq(leads.id, seeds.leadIds[0]!));

    const { users } = await import('@crm/db');
    await db
      .update(users)
      .set({ telegramChatId: '111222333' })
      .where(eq(users.id, seeds.saleCs1A.id));
    await db
      .update(users)
      .set({ telegramChatId: '444555666' })
      .where(eq(users.id, seeds.adminCs1.id));

    const result = await checkHotLeads(db);
    expect(result.alerted).toBe(1);

    const notis = await db.select().from(notificationLog);
    const hot3d = notis.filter((n) => n.type === 'lead_hot_3d');
    const hot3dAdmin = notis.filter((n) => n.type === 'lead_hot_3d_admin');
    expect(hot3d.length).toBeGreaterThanOrEqual(1);
    expect(hot3dAdmin.length).toBeGreaterThanOrEqual(1);
    expect(hot3dAdmin[0]?.targetChatId).toBe('444555666');
  });
});
```

### Task 2.5: Commit events + stale check

```bash
git add apps/api/src/modules/leads/events.ts apps/api/src/modules/notifications/ apps/api/src/__tests__/integration/
git commit -m "feat(api): wire lead events + stale/hot check with dedup notifications"
```

---

## Phase 3 — Reports + Scheduled Handler (tasks 3.1–3.5)

### Task 3.1: Report generation service

**Files:**
- Create: `apps/api/src/modules/notifications/reports.ts`

- [ ] **Step 1:** Implement `computeReportMetrics`, `sendDailyReports`, `sendWeeklyReports`, `sendMonthlyReports`.

This is a large file but follows a pattern: query D1 for aggregates → format message → insert notification_log. The implementer should:

1. For daily: iterate active branches, compute metrics for yesterday (leads received, closed, stale, hot, uncontacted), format via `formatDailyReport` + `formatCeoDailyReport`, insert into notification_log
2. For weekly: same pattern but window is last 7 days, compare with 7 days before that
3. For monthly: window is last month, compare with month before

**Key helper — `computeReportMetrics(db, branchId, windowStart, windowEnd)`:**

```ts
import { and, eq, gte, lt, lte, sql, isNull } from 'drizzle-orm';
import { leads, users, branches, systemSettings } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { createNotificationsRepo } from './repo.js';
import { DAY_MS } from '../../lib/time.js';
import {
  formatDailyReport,
  formatCeoDailyReport,
  formatWeeklyReport,
  formatMonthlyReport,
  type DailyReportData,
  type CeoDailyReportData,
  type WeeklyReportData,
  type MonthlyReportData,
} from '@crm/telegram/templates';

async function computeMetrics(
  db: AppDb,
  branchId: string | null,
  windowStart: number,
  windowEnd: number,
) {
  const branchFilter = branchId ? eq(leads.branchId, branchId) : undefined;

  const newLeads = await db
    .select({ c: sql<number>`COUNT(*)` })
    .from(leads)
    .where(and(branchFilter, gte(leads.receivedAt, windowStart), lt(leads.receivedAt, windowEnd)));

  const closed = await db
    .select({ c: sql<number>`COUNT(*)` })
    .from(leads)
    .where(
      and(branchFilter, eq(leads.status, 'purchased'), gte(leads.closedAt, windowStart), lt(leads.closedAt, windowEnd)),
    );

  const hotUnresolved = await db
    .select({ c: sql<number>`COUNT(*)` })
    .from(leads)
    .where(
      and(
        branchFilter,
        eq(leads.priority, 'hot'),
        sql`${leads.status} NOT IN ('purchased','lost','closing','deposit','installment')`,
      ),
    );

  const stale24h = await db
    .select({ c: sql<number>`COUNT(*)` })
    .from(leads)
    .where(
      and(
        branchFilter,
        sql`${leads.status} NOT IN ('purchased','lost')`,
        lt(leads.lastStatusAt, Date.now() - DAY_MS),
      ),
    );

  const uncontacted = await db
    .select({ c: sql<number>`COUNT(*)` })
    .from(leads)
    .where(and(branchFilter, eq(leads.status, 'uncontacted')));

  return {
    newLeads: Number(newLeads[0]?.c ?? 0),
    closed: Number(closed[0]?.c ?? 0),
    hotUnresolved: Number(hotUnresolved[0]?.c ?? 0),
    stale24h: Number(stale24h[0]?.c ?? 0),
    uncontacted: Number(uncontacted[0]?.c ?? 0),
  };
}

export async function sendDailyReports(db: AppDb): Promise<{ sent: number }> {
  const repo = createNotificationsRepo(db);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const yesterdayStart = todayStart - DAY_MS;
  const dateStr = now.toLocaleDateString('vi-VN');

  const allBranches = await db.select().from(branches).where(eq(branches.active, true));
  let sent = 0;

  for (const branch of allBranches) {
    if (!branch.telegramGroupId) continue;
    const m = await computeMetrics(db, branch.id, yesterdayStart, todayStart);
    const total = m.newLeads;
    const accepted = total - m.uncontacted;
    const data: DailyReportData = {
      branchName: branch.name,
      date: dateStr,
      newLeadsYesterday: m.newLeads,
      closedYesterday: m.closed,
      acceptedOfNew: `${accepted}/${total}`,
      hotUnresolved: m.hotUnresolved,
      stale24h: m.stale24h,
      uncontacted: m.uncontacted,
    };
    await repo.insert({
      type: 'daily_report_cs',
      targetChatId: branch.telegramGroupId,
      payload: formatDailyReport(data),
    });
    sent++;
  }

  // CEO report
  const ceoGroupSetting = await db.query.systemSettings.findFirst({
    where: eq(systemSettings.key, 'ceo_group_chat_id'),
  });
  if (ceoGroupSetting?.value) {
    const globalM = await computeMetrics(db, null, yesterdayStart, todayStart);
    // top sales
    const topSalesRaw = await db
      .select({
        saleId: leads.assignedSaleId,
        closed: sql<number>`COUNT(*)`,
      })
      .from(leads)
      .where(and(eq(leads.status, 'purchased'), gte(leads.closedAt, yesterdayStart), lt(leads.closedAt, todayStart)))
      .groupBy(leads.assignedSaleId)
      .orderBy(sql`COUNT(*) DESC`)
      .limit(3);

    const topSales = [];
    for (const r of topSalesRaw) {
      if (r.saleId) {
        const sale = await db.query.users.findFirst({ where: eq(users.id, r.saleId) });
        if (sale) topSales.push({ name: sale.displayName, closed: Number(r.closed) });
      }
    }

    // worst branch by stale count
    let worstBranch: CeoDailyReportData['worstBranch'] = null;
    let maxStale = 0;
    for (const branch of allBranches) {
      const bm = await computeMetrics(db, branch.id, yesterdayStart, todayStart);
      if (bm.stale24h > maxStale) {
        maxStale = bm.stale24h;
        worstBranch = { name: branch.name, staleCount: bm.stale24h };
      }
    }

    const totalLeadsAll = await db.select({ c: sql<number>`COUNT(*)` }).from(leads);
    const closeRate = Number(totalLeadsAll[0]?.c ?? 0) > 0
      ? ((globalM.closed / Number(totalLeadsAll[0]?.c ?? 1)) * 100).toFixed(1) + '%'
      : '0%';

    const ceoData: CeoDailyReportData = {
      date: dateStr,
      totalNew: globalM.newLeads,
      totalClosed: globalM.closed,
      closeRate,
      topSales,
      worstBranch,
    };
    await repo.insert({
      type: 'daily_report_ceo',
      targetChatId: ceoGroupSetting.value,
      payload: formatCeoDailyReport(ceoData),
    });
    sent++;
  }

  return { sent };
}

export async function sendWeeklyReports(db: AppDb): Promise<{ sent: number }> {
  const repo = createNotificationsRepo(db);
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const weekStart = todayStart - 7 * DAY_MS;
  const prevWeekStart = weekStart - 7 * DAY_MS;
  const weekRange = `${new Date(weekStart).toLocaleDateString('vi-VN')} - ${new Date(todayStart - DAY_MS).toLocaleDateString('vi-VN')}`;

  const allBranches = await db.select().from(branches).where(eq(branches.active, true));
  let sent = 0;

  for (const branch of allBranches) {
    if (!branch.telegramGroupId) continue;
    const m = await computeMetrics(db, branch.id, weekStart, todayStart);
    const pm = await computeMetrics(db, branch.id, prevWeekStart, weekStart);
    const rate = m.newLeads > 0 ? ((m.closed / m.newLeads) * 100).toFixed(1) + '%' : '0%';
    const prevRate = pm.newLeads > 0 ? ((pm.closed / pm.newLeads) * 100).toFixed(1) + '%' : '0%';

    // Top sales in this branch for this week
    const topSalesRaw = await db
      .select({ saleId: leads.assignedSaleId, closed: sql<number>`COUNT(*)` })
      .from(leads)
      .where(
        and(
          eq(leads.branchId, branch.id),
          eq(leads.status, 'purchased'),
          gte(leads.closedAt, weekStart),
          lt(leads.closedAt, todayStart),
        ),
      )
      .groupBy(leads.assignedSaleId)
      .orderBy(sql`COUNT(*) DESC`)
      .limit(3);

    const topSales = [];
    for (const r of topSalesRaw) {
      if (r.saleId) {
        const sale = await db.query.users.findFirst({ where: eq(users.id, r.saleId) });
        if (sale) topSales.push({ name: sale.displayName, closed: Number(r.closed), rate: '—' });
      }
    }

    const data: WeeklyReportData = {
      branchName: branch.name,
      weekRange,
      totalLeads: m.newLeads,
      totalClosed: m.closed,
      closeRate: rate,
      prevCloseRate: prevRate,
      topSales,
      hotRemaining: m.hotUnresolved,
      staleRemaining: m.stale24h,
    };
    await repo.insert({
      type: 'weekly_report_cs',
      targetChatId: branch.telegramGroupId,
      payload: formatWeeklyReport(data),
    });
    sent++;
  }

  // CEO weekly — same structure, global scope
  const ceoGroupSetting = await db.query.systemSettings.findFirst({
    where: eq(systemSettings.key, 'ceo_group_chat_id'),
  });
  if (ceoGroupSetting?.value) {
    const m = await computeMetrics(db, null, weekStart, todayStart);
    const pm = await computeMetrics(db, null, prevWeekStart, weekStart);
    const rate = m.newLeads > 0 ? ((m.closed / m.newLeads) * 100).toFixed(1) + '%' : '0%';
    const prevRate = pm.newLeads > 0 ? ((pm.closed / pm.newLeads) * 100).toFixed(1) + '%' : '0%';
    const data: WeeklyReportData = {
      branchName: 'TOÀN HỆ THỐNG',
      weekRange,
      totalLeads: m.newLeads,
      totalClosed: m.closed,
      closeRate: rate,
      prevCloseRate: prevRate,
      topSales: [],
      hotRemaining: m.hotUnresolved,
      staleRemaining: m.stale24h,
    };
    await repo.insert({
      type: 'weekly_report_ceo',
      targetChatId: ceoGroupSetting.value,
      payload: formatWeeklyReport(data),
    });
    sent++;
  }

  return { sent };
}

export async function sendMonthlyReports(db: AppDb): Promise<{ sent: number }> {
  const repo = createNotificationsRepo(db);
  const now = new Date();
  const monthStart = new Date(now.getFullYear(), now.getMonth() - 1, 1).getTime();
  const monthEnd = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  const prevMonthStart = new Date(now.getFullYear(), now.getMonth() - 2, 1).getTime();
  const monthYear = `${now.getMonth()}/${now.getFullYear()}`;

  const ceoGroupSetting = await db.query.systemSettings.findFirst({
    where: eq(systemSettings.key, 'ceo_group_chat_id'),
  });
  if (!ceoGroupSetting?.value) return { sent: 0 };

  const m = await computeMetrics(db, null, monthStart, monthEnd);
  const pm = await computeMetrics(db, null, prevMonthStart, monthStart);
  const rate = m.newLeads > 0 ? ((m.closed / m.newLeads) * 100).toFixed(1) + '%' : '0%';
  const prevRate = pm.newLeads > 0 ? ((pm.closed / pm.newLeads) * 100).toFixed(1) + '%' : '0%';

  const allBranches = await db.select().from(branches).where(eq(branches.active, true));
  const branchBreakdown = [];
  for (const branch of allBranches) {
    const bm = await computeMetrics(db, branch.id, monthStart, monthEnd);
    const bRate = bm.newLeads > 0 ? ((bm.closed / bm.newLeads) * 100).toFixed(1) + '%' : '0%';
    branchBreakdown.push({ name: branch.name, leads: bm.newLeads, closed: bm.closed, rate: bRate });
  }

  // Top sales globally
  const topSalesRaw = await db
    .select({ saleId: leads.assignedSaleId, closed: sql<number>`COUNT(*)` })
    .from(leads)
    .where(and(eq(leads.status, 'purchased'), gte(leads.closedAt, monthStart), lt(leads.closedAt, monthEnd)))
    .groupBy(leads.assignedSaleId)
    .orderBy(sql`COUNT(*) DESC`)
    .limit(5);
  const topSales = [];
  for (const r of topSalesRaw) {
    if (r.saleId) {
      const sale = await db.query.users.findFirst({ where: eq(users.id, r.saleId) });
      if (sale) topSales.push({ name: sale.displayName, closed: Number(r.closed) });
    }
  }

  const data: MonthlyReportData = {
    monthYear,
    totalLeads: m.newLeads,
    totalClosed: m.closed,
    closeRate: rate,
    prevCloseRate: prevRate,
    branchBreakdown,
    topSales,
    topSource: null, // simplified for MVP
  };

  await repo.insert({
    type: 'monthly_report_ceo',
    targetChatId: ceoGroupSetting.value,
    payload: formatMonthlyReport(data),
  });

  return { sent: 1 };
}
```

### Task 3.2: Scheduled handler

**Files:**
- Create: `apps/api/src/scheduled.ts`

- [ ] **Step 1:**

```ts
import type { CloudflareBindings } from './env.js';
import { createDb } from './lib/db.js';
import { createNotificationsRepo } from './modules/notifications/repo.js';
import { dispatchPendingNotifications } from './modules/notifications/service.js';
import { checkStaleLeads, checkHotLeads } from './modules/notifications/stale.js';
import { sendDailyReports, sendWeeklyReports, sendMonthlyReports } from './modules/notifications/reports.js';

export async function handleScheduled(
  event: { cron: string; scheduledTime: number },
  env: CloudflareBindings,
): Promise<void> {
  const db = createDb(env.DB);

  switch (event.cron) {
    case '*/5 * * * *': {
      const repo = createNotificationsRepo(db);
      const result = await dispatchPendingNotifications({ repo, botToken: env.TELEGRAM_BOT_TOKEN });
      console.log(`[cron:dispatch] sent=${result.sent} failed=${result.failed}`);
      break;
    }
    case '*/15 * * * *': {
      const stale = await checkStaleLeads(db);
      const hot = await checkHotLeads(db);
      console.log(`[cron:stale] stale24h=${stale.alerted} hot3d=${hot.alerted}`);
      break;
    }
    case '0 1 * * *': {
      const result = await sendDailyReports(db);
      console.log(`[cron:daily] sent=${result.sent}`);
      break;
    }
    case '0 1 * * 1': {
      const result = await sendWeeklyReports(db);
      console.log(`[cron:weekly] sent=${result.sent}`);
      break;
    }
    case '0 1 1 * *': {
      const result = await sendMonthlyReports(db);
      console.log(`[cron:monthly] sent=${result.sent}`);
      break;
    }
    default:
      console.warn(`[cron] Unknown cron: ${event.cron}`);
  }
}
```

### Task 3.3: Export scheduled from index.ts

**Files:**
- Modify: `apps/api/src/index.ts`

- [ ] **Step 1:** Replace entire file:

```ts
import { createApp } from './app.js';
import { handleScheduled } from './scheduled.js';
import type { CloudflareBindings } from './env.js';

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(event: { cron: string; scheduledTime: number }, env: CloudflareBindings, ctx: ExecutionContext) {
    ctx.waitUntil(handleScheduled(event, env));
  },
};
```

### Task 3.4: Commit reports + scheduled handler

```bash
git add apps/api/
git commit -m "feat(api): daily/weekly/monthly reports + scheduled cron handler"
```

---

## Phase 4 — Bind Telegram (tasks 4.1–4.4)

### Task 4.1: Add bind-telegram endpoint to auth routes

**Files:**
- Modify: `apps/api/src/modules/auth/routes.ts`

- [ ] **Step 1:** Add endpoint after `/change-password`:

```ts
authRoutes.post('/bind-telegram', requireAuth, async (c) => {
  const u = getUser(c as any);
  const { chatId } = z.object({ chatId: z.string().min(1) }).parse(await c.req.json());
  const db = createDb(c.env.DB);
  const { users } = await import('@crm/db');
  const { eq } = await import('drizzle-orm');
  await db.update(users).set({ telegramChatId: chatId, updatedAt: Date.now() }).where(eq(users.id, u.id));
  return c.json({ ok: true });
});
```

Add `import { z } from 'zod';` at the top if not already imported.

### Task 4.2: Integration test for bind-telegram

**Files:**
- Create: `apps/api/src/__tests__/integration/bind-telegram.test.ts`

- [ ] **Step 1:**

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('POST /api/v1/auth/bind-telegram', () => {
  it('binds telegram chat id for the current user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/bind-telegram', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chatId: '12345678' }),
    });
    expect(res.status).toBe(200);

    // Verify via /me
    const meRes = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/auth/me');
    const body = (await meRes.json()) as { user: { telegramChatId: string } };
    expect(body.user.telegramChatId).toBe('12345678');
  });
});
```

### Task 4.3: Bind Telegram web page

**Files:**
- Create: `apps/web/src/pages/BindTelegramPage.tsx`
- Modify: `apps/web/src/router.tsx`

- [ ] **Step 1: BindTelegramPage.tsx**

```tsx
import { useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { api, ApiError } from '@/lib/api';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card } from '@/components/ui/card';

export function BindTelegramPage() {
  const { user, refresh } = useAuth();
  const [chatId, setChatId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  async function onSubmit() {
    setError(null);
    setSuccess(false);
    setSubmitting(true);
    try {
      await api.post('/auth/bind-telegram', { chatId });
      await refresh();
      setSuccess(true);
    } catch (err) {
      if (err instanceof ApiError) setError(err.message);
      else setError('Lỗi không xác định');
    } finally {
      setSubmitting(false);
    }
  }

  const isConnected = !!user?.telegramChatId;

  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-4 text-2xl font-bold">Kết nối Telegram</h1>
      <Card className="p-6 space-y-4">
        {isConnected && !success ? (
          <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-800">
            ✅ Đã kết nối Telegram (Chat ID: {user.telegramChatId})
          </div>
        ) : null}

        <div className="space-y-2 text-sm text-muted-foreground">
          <p><strong>Bước 1:</strong> Mở Telegram, tìm bot <code>@vfvh_crm_bot</code></p>
          <p><strong>Bước 2:</strong> Gửi lệnh <code>/start</code> cho bot</p>
          <p><strong>Bước 3:</strong> Bot sẽ trả về Chat ID của bạn. Nhập vào ô dưới đây:</p>
        </div>

        <div>
          <Label htmlFor="chatId">Telegram Chat ID</Label>
          <Input
            id="chatId"
            value={chatId}
            onChange={(e) => setChatId(e.target.value)}
            placeholder="VD: 123456789"
          />
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}
        {success && (
          <div className="rounded-md border border-green-300 bg-green-50 p-3 text-sm text-green-800">
            ✅ Kết nối thành công! Bạn sẽ nhận thông báo qua Telegram.
          </div>
        )}

        <Button onClick={onSubmit} disabled={!chatId || submitting} className="w-full">
          {submitting ? 'Đang kết nối…' : 'Kết nối Telegram'}
        </Button>
      </Card>
    </div>
  );
}
```

- [ ] **Step 2:** Add route to `router.tsx`. Add inside the `appRoute.addChildren([...])` array:

```tsx
import { BindTelegramPage } from '@/pages/BindTelegramPage';

const bindTelegramRoute = createRoute({
  getParentRoute: () => appRoute,
  path: '/bind-telegram',
  component: BindTelegramPage,
});
```

And include `bindTelegramRoute` in the children array.

- [ ] **Step 3:** Add link in Sidebar.tsx or TopBar avatar menu for "Kết nối Telegram".

### Task 4.4: Commit bind telegram

```bash
git add apps/
git commit -m "feat: bind-telegram API endpoint + web page"
```

---

## Phase 5 — Final verification (tasks 5.1–5.4)

### Task 5.1: Run all tests

Run: `pnpm test`

Expected: All existing tests (69) + new notification tests (~7) + bind-telegram test (1) + telegram client test (3) = ~80+ tests pass.

### Task 5.2: Typecheck all

Run: `pnpm typecheck`

Expected: clean.

### Task 5.3: Update README

Append to README.md section "Scope of sub-plan 2":

```markdown
## Scope of sub-plan 2

- Telegram Bot API client (`packages/telegram/`)
- Notification dispatch via `notification_log` with 3-attempt retry
- Lead assigned DM to Sale
- Purchase celebration to CS group + CEO group
- Stale lead check: 24h no update → DM Sale + group CS (dedup per 24h)
- Hot lead check: 3d no activity → DM Sale + DM Admin + group CS (dedup per 24h)
- Daily/Weekly/Monthly reports via cron
- Bind Telegram self-service (API + web page)
- 5 Cloudflare Cron Triggers configured in wrangler.toml
```

### Task 5.4: Commit + tag

```bash
git add .
git commit -m "docs: sub-plan 2 scope in README"
git tag v0.2.0-subplan2
```

Verify: `git tag -l` shows both tags.

---

## Notes for Sub-plans 3–4

1. **Reports API** (sub-plan 3) — the `computeReportMetrics` helper in `notifications/reports.ts` can be reused/imported by `reports/service.ts` for the dashboard API endpoints.
2. **system_settings** — `ceo_group_chat_id` must be set via direct D1 insert or a future settings UI (sub-plan 4). For local testing, use the seed script or `wrangler d1 execute`.
3. **Telegram bot webhook** — the spec mentions `POST /telegram/webhook` for bot `/start` binding. In this sub-plan we use a simpler approach (manual chat ID entry). Sub-plan 4 can add the webhook if desired.
4. **Cron testing in CI** — the scheduled handler can be tested by calling `handleScheduled({ cron: '*/5 * * * *', scheduledTime: Date.now() }, env)` directly in integration tests.
