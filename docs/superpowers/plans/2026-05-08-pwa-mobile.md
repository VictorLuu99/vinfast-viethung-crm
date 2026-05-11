# PWA Mobile App Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Convert the React web CRM into an installable PWA with offline app-shell caching and Web Push notifications for both Android and iOS, integrating push as a parallel channel alongside the existing Telegram notifications.

**Architecture:** `vite-plugin-pwa` (Workbox) generates the service worker and manifest. A new `push` module on the API exposes subscribe/unsubscribe/test endpoints; existing event sites in `apps/api/src/modules/leads/events.ts` call the push fan-out alongside the Telegram enqueue. Push delivery uses a Workers-compatible Web Push library validated by an early spike. iOS Web Push (16.4+, standalone-only) is detected client-side with appropriate UX guides.

**Tech Stack:** Vite 5 + `vite-plugin-pwa` (Workbox), Hono on Cloudflare Workers, D1 + Drizzle ORM, React 18 + TanStack Router/Query, Web Push API + VAPID, web-push library TBD (spike).

**Spec:** `docs/superpowers/specs/2026-05-08-pwa-mobile-design.md`

---

## File Structure

### New files

| File                                                            | Responsibility                                                  |
| --------------------------------------------------------------- | --------------------------------------------------------------- |
| `packages/db/src/migrations/00XX_push_subscriptions.sql`        | Drizzle-generated migration for new table + column.             |
| `apps/api/src/modules/push/repo.ts`                             | DB access for `push_subscriptions`.                             |
| `apps/api/src/modules/push/service.ts`                          | `notifyUser()` fan-out helper used by event sites.              |
| `apps/api/src/modules/push/sender.ts`                           | Workers-compatible web-push sender (chosen in spike).           |
| `apps/api/src/modules/push/routes.ts`                           | `POST /api/v1/push/subscribe`, `DELETE /api/v1/push/subscribe/:id`, `POST /api/v1/push/test`. |
| `apps/api/src/modules/push/types.ts`                            | Shared types for push payloads.                                 |
| `apps/api/src/modules/push/__tests__/routes.test.ts`            | Integration tests for endpoints.                                |
| `apps/api/src/modules/push/__tests__/service.test.ts`           | Unit tests for fan-out helper (mocked sender).                  |
| `apps/api/src/modules/push/__tests__/sender.test.ts`            | Unit tests for VAPID JWT + payload encryption (if hand-rolled). |
| `scripts/generate-vapid-keys.mjs`                               | One-off VAPID keypair generator.                                |
| `docs/runbooks/vapid-key-rotation.md`                           | Manual rotation runbook.                                        |
| `docs/manual-qa-pwa.md`                                         | Manual QA checklist for releases.                               |
| `apps/web/src/lib/push/platform.ts`                             | iOS/Android/standalone detection helpers.                       |
| `apps/web/src/lib/push/subscription.ts`                         | Subscribe/unsubscribe helpers wrapping `pushManager` + API.     |
| `apps/web/src/lib/push/__tests__/platform.test.ts`              | Unit tests for detection helpers.                               |
| `apps/web/src/components/pwa/InstallPrompt.tsx`                 | Platform-aware install banner/modal.                            |
| `apps/web/src/components/pwa/PushPermissionPrompt.tsx`          | Smart-timed permission request.                                 |
| `apps/web/src/components/pwa/UpdateAvailableToast.tsx`          | Surfaces new SW version with refresh CTA.                       |

### Modified files

| File                                                            | Change                                                          |
| --------------------------------------------------------------- | --------------------------------------------------------------- |
| `packages/db/src/schema.ts`                                     | Add `pushSubscriptions` table; add `pushEnabled` column to `users`. |
| `packages/db/src/index.ts`                                      | Re-export new table.                                            |
| `apps/api/src/env.ts`                                           | Add `VAPID_PRIVATE_KEY`, `VAPID_PUBLIC_KEY`, `VAPID_SUBJECT` to `CloudflareBindings`. |
| `apps/api/src/app.ts`                                           | Mount `pushRoutes` at `/api/v1/push`.                           |
| `apps/api/src/modules/leads/events.ts`                          | Call `pushService.notifyUser` alongside each `repo.insert(...)` (Telegram enqueue). |
| `apps/api/src/modules/leads/service.ts`                         | Pass `ctx.executionCtx` (for `waitUntil`) into `LeadEventContext`. |
| `apps/api/src/modules/users/routes.ts` + `service.ts` + `repo.ts` | Add `PATCH /me/push-enabled` endpoint to toggle `users.push_enabled`. |
| `apps/api/wrangler.toml`                                        | Document VAPID secrets (set via `wrangler secret put`).         |
| `apps/web/package.json`                                         | Add `vite-plugin-pwa` dev dep.                                  |
| `apps/web/vite.config.ts`                                       | Configure `VitePWA` plugin (manifest + Workbox runtime caching). |
| `apps/web/index.html`                                           | Add `viewport-fit=cover`; remove static `<link rel="manifest">` (plugin injects). |
| `apps/web/src/styles/index.css` (or main CSS)                   | Add `env(safe-area-inset-*)` to header/footer; `overscroll-behavior: contain` on scroll containers. |
| `apps/web/src/env.ts`                                           | Read `VITE_VAPID_PUBLIC_KEY`.                                   |
| `apps/web/src/main.tsx`                                         | Register SW (via `virtual:pwa-register/react`); mount `<UpdateAvailableToast />`. |
| `apps/web/src/components/layout/AppShell.tsx`                   | Mount `<InstallPrompt />` and `<PushPermissionPrompt />`.       |
| `apps/web/src/pages/SettingsPage.tsx`                           | Add "Nhận thông báo đẩy" checkbox bound to `users.push_enabled`. |
| `apps/web/src/contexts/AuthContext.tsx` (or logout location)    | Call `unsubscribeFromPush()` before clearing session.           |
| `apps/web/src/pages/LoginPage.tsx`                              | Honor `?from=<path>` query param to redirect after login (deep-link fallback). |
| `apps/web/public/site.webmanifest`                              | Delete (replaced by `vite-plugin-pwa`-generated manifest).      |
| `.gitignore`                                                    | Ignore generated VAPID key files (if any).                      |

---

## Phase A: Backend Foundation

### Task A1: Add `push_subscriptions` table and `users.push_enabled` column

**Files:**
- Modify: `packages/db/src/schema.ts`
- Modify: `packages/db/src/index.ts`
- Create: `packages/db/src/migrations/00XX_push_subscriptions.sql` (generated)
- Create: `packages/db/src/migrations/meta/00XX_snapshot.json` (generated)

- [ ] **Step 1: Add the new table and column to schema.ts**

In `packages/db/src/schema.ts`, after the `users` table definition, add the `pushEnabled` column to `users`:

```ts
// Inside the users sqliteTable definition, add:
pushEnabled: integer('push_enabled', { mode: 'boolean' }).notNull().default(true),
```

Then, after the `notificationLog` table, add:

```ts
/* -------------------------------------------------------------------------
 * push_subscriptions
 * One row per (user, device). endpoint is globally unique; on conflict the
 * row is overwritten — last writer wins (handles shared devices).
 * ------------------------------------------------------------------------- */
export const pushSubscriptions = sqliteTable(
  'push_subscriptions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    endpoint: text('endpoint').notNull().unique(),
    p256dhKey: text('p256dh_key').notNull(),
    authKey: text('auth_key').notNull(),
    userAgent: text('user_agent'),
    createdAt: integer('created_at').notNull(),
    lastUsedAt: integer('last_used_at').notNull(),
  },
  (t) => ({
    idxUser: index('idx_push_subs_user').on(t.userId),
  }),
);

export type PushSubscriptionRow = typeof pushSubscriptions.$inferSelect;
```

- [ ] **Step 2: Re-export from packages/db/src/index.ts**

Add `pushSubscriptions` and `PushSubscriptionRow` to the re-exports in `packages/db/src/index.ts` (follow existing pattern).

- [ ] **Step 3: Generate the migration**

Run: `pnpm db:generate`
Expected: a new file `packages/db/src/migrations/00XX_<random>.sql` is created with `CREATE TABLE push_subscriptions ...` and `ALTER TABLE users ADD COLUMN push_enabled INTEGER NOT NULL DEFAULT 1`. A new snapshot JSON appears under `migrations/meta/`.

- [ ] **Step 4: Apply to local DB and verify**

Run: `pnpm db:migrate:local`
Expected: migration applies without error.
Verify: `wrangler d1 execute crm_vfvh --local --command "PRAGMA table_info(push_subscriptions);"` shows the columns.

- [ ] **Step 5: Commit**

```bash
git add packages/db/src/schema.ts packages/db/src/index.ts packages/db/src/migrations/
git commit -m "feat(db): add push_subscriptions table and users.push_enabled column"
```

---

### Task A2: Add VAPID env bindings

**Files:**
- Modify: `apps/api/src/env.ts`

- [ ] **Step 1: Extend `CloudflareBindings`**

Add three new fields:

```ts
VAPID_PUBLIC_KEY: string;
VAPID_PRIVATE_KEY: string;
VAPID_SUBJECT: string; // e.g., "mailto:admin@vinfastviethung.com"
```

- [ ] **Step 2: Verify typecheck passes**

Run: `pnpm --filter @crm/api typecheck`
Expected: clean. Existing tests will fail at setup until secrets are provided in test env (handled in Task A4).

- [ ] **Step 3: Commit**

```bash
git add apps/api/src/env.ts
git commit -m "feat(api): add VAPID env bindings to CloudflareBindings"
```

---

### Task A3: VAPID keygen script + runbook

**Files:**
- Create: `scripts/generate-vapid-keys.mjs`
- Create: `docs/runbooks/vapid-key-rotation.md`

- [ ] **Step 1: Write the keygen script**

Create `scripts/generate-vapid-keys.mjs`. It must produce a P-256 ECDSA keypair in URL-safe base64 format suitable for VAPID. Use Node's `crypto.subtle`:

```js
import { webcrypto } from 'node:crypto';

const { publicKey, privateKey } = await webcrypto.subtle.generateKey(
  { name: 'ECDSA', namedCurve: 'P-256' },
  true,
  ['sign', 'verify'],
);

const rawPublic = new Uint8Array(await webcrypto.subtle.exportKey('raw', publicKey));
const jwkPrivate = await webcrypto.subtle.exportKey('jwk', privateKey);

const b64url = (buf) =>
  Buffer.from(buf).toString('base64').replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');

console.log('VAPID_PUBLIC_KEY:', b64url(rawPublic));
console.log('VAPID_PRIVATE_KEY (jwk d):', jwkPrivate.d);
console.log('\nSet via:');
console.log('  cd apps/api && wrangler secret put VAPID_PRIVATE_KEY');
console.log('  cd apps/api && wrangler secret put VAPID_PUBLIC_KEY');
console.log('  cd apps/api && wrangler secret put VAPID_SUBJECT  # e.g. mailto:admin@yourdomain.com');
console.log('  Add VITE_VAPID_PUBLIC_KEY=<public key> to apps/web/.env');
```

- [ ] **Step 2: Run it once locally to generate dev keys**

Run: `node scripts/generate-vapid-keys.mjs`
Expected: outputs the two keys + instructions.
Save the output to `apps/web/.env` (`VITE_VAPID_PUBLIC_KEY=...`) and to `apps/api/.dev.vars` (Workers local secrets file — three lines: `VAPID_PUBLIC_KEY=`, `VAPID_PRIVATE_KEY=`, `VAPID_SUBJECT=`).
**Do not commit `.env` or `.dev.vars`.**

- [ ] **Step 3: Write the rotation runbook**

Create `docs/runbooks/vapid-key-rotation.md`:

```markdown
# VAPID Key Rotation Runbook

## When to rotate
- Suspected key compromise
- Annual security hygiene

## Impact
**All existing push subscriptions become invalid.** Every user must re-subscribe from their device. Plan rotations during low-activity periods and send a Telegram heads-up.

## Steps
1. Generate new keypair: `node scripts/generate-vapid-keys.mjs`
2. Update Workers secrets:
   - `cd apps/api && wrangler secret put VAPID_PUBLIC_KEY`
   - `cd apps/api && wrangler secret put VAPID_PRIVATE_KEY`
3. Update frontend env: set `VITE_VAPID_PUBLIC_KEY` in deploy env, redeploy `apps/web`.
4. Truncate the subscriptions table to force re-subscribe:
   `wrangler d1 execute crm_vfvh --remote --command "DELETE FROM push_subscriptions;"`
5. Notify users via Telegram to reopen the app and re-enable notifications.
```

- [ ] **Step 4: Commit (script + runbook only; no keys)**

```bash
git add scripts/generate-vapid-keys.mjs docs/runbooks/vapid-key-rotation.md
git commit -m "feat: add VAPID keygen script and rotation runbook"
```

- [ ] **Step 5: Add `.dev.vars` to .gitignore if not already there**

Run: `grep -q "^.dev.vars" .gitignore || echo ".dev.vars" >> .gitignore`
Then: `git diff .gitignore` to confirm.
If changed, commit: `git add .gitignore && git commit -m "chore: ignore wrangler .dev.vars"`.

---

### Task A4: Push module skeleton (types + repo)

**Files:**
- Create: `apps/api/src/modules/push/types.ts`
- Create: `apps/api/src/modules/push/repo.ts`
- Create: `apps/api/src/modules/push/__tests__/repo.test.ts`

- [ ] **Step 1: Write types**

Create `apps/api/src/modules/push/types.ts`:

```ts
export interface SubscribeInput {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  userAgent?: string | null;
}

export interface PushPayload {
  title: string;
  body: string;
  /** Path to deep-link to (e.g. "/leads/01H..."). Frontend prepends origin. */
  deepLinkUrl?: string;
  /** Optional tag to dedupe notifications on the device. */
  tag?: string;
}
```

- [ ] **Step 2: Write the failing repo test**

Create `apps/api/src/modules/push/__tests__/repo.test.ts`. Use the existing `setupTestApp()` / `seedTest()` test helpers (see `apps/api/src/modules/leads/__tests__/` for examples). Tests:

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../../../test/helpers/setup.js';
import { createPushRepo } from '../repo.js';

describe('pushRepo', () => {
  it('upserts by endpoint, last writer wins on user_id', async () => {
    const { db, seeds } = await setupTestApp();
    const repo = createPushRepo(db);
    const [userA, userB] = seeds.users; // assume seed has at least 2 users

    const id1 = await repo.upsert({
      userId: userA.id,
      endpoint: 'https://fcm.example/abc',
      p256dhKey: 'p256-1',
      authKey: 'auth-1',
      userAgent: 'iPhone',
    });

    const id2 = await repo.upsert({
      userId: userB.id, // different user, same endpoint
      endpoint: 'https://fcm.example/abc',
      p256dhKey: 'p256-2',
      authKey: 'auth-2',
      userAgent: 'iPhone',
    });

    expect(id2).toBe(id1); // same row id, just updated
    const rows = await repo.listByUser(userA.id);
    expect(rows).toHaveLength(0); // ownership transferred
    const rowsB = await repo.listByUser(userB.id);
    expect(rowsB).toHaveLength(1);
    expect(rowsB[0].p256dhKey).toBe('p256-2');
  });

  it('deletes by id scoped to user', async () => {
    const { db, seeds } = await setupTestApp();
    const repo = createPushRepo(db);
    const id = await repo.upsert({
      userId: seeds.users[0].id,
      endpoint: 'https://fcm.example/del',
      p256dhKey: 'p',
      authKey: 'a',
      userAgent: null,
    });
    const deleted = await repo.deleteByIdForUser(id, seeds.users[0].id);
    expect(deleted).toBe(true);
    expect(await repo.listByUser(seeds.users[0].id)).toHaveLength(0);
  });

  it('deletes by endpoint (used when push send returns 404/410)', async () => {
    const { db, seeds } = await setupTestApp();
    const repo = createPushRepo(db);
    await repo.upsert({
      userId: seeds.users[0].id,
      endpoint: 'https://fcm.example/dead',
      p256dhKey: 'p',
      authKey: 'a',
      userAgent: null,
    });
    await repo.deleteByEndpoint('https://fcm.example/dead');
    expect(await repo.listByUser(seeds.users[0].id)).toHaveLength(0);
  });
});
```

- [ ] **Step 3: Run test to confirm it fails**

Run: `pnpm --filter @crm/api test push/__tests__/repo`
Expected: FAIL — `createPushRepo` not found.

- [ ] **Step 4: Implement the repo**

Create `apps/api/src/modules/push/repo.ts`:

```ts
import { eq, and } from 'drizzle-orm';
import { pushSubscriptions } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { newId } from '@crm/shared/utils/ulid';

export interface UpsertInput {
  userId: string;
  endpoint: string;
  p256dhKey: string;
  authKey: string;
  userAgent: string | null;
}

export function createPushRepo(db: AppDb) {
  return {
    /** Upsert by endpoint. Returns the row id. Last writer wins on user_id. */
    async upsert(input: UpsertInput): Promise<string> {
      const now = Date.now();
      const existing = await db.query.pushSubscriptions.findFirst({
        where: eq(pushSubscriptions.endpoint, input.endpoint),
      });
      if (existing) {
        await db
          .update(pushSubscriptions)
          .set({
            userId: input.userId,
            p256dhKey: input.p256dhKey,
            authKey: input.authKey,
            userAgent: input.userAgent,
            lastUsedAt: now,
          })
          .where(eq(pushSubscriptions.id, existing.id));
        return existing.id;
      }
      const id = newId();
      await db.insert(pushSubscriptions).values({
        id,
        userId: input.userId,
        endpoint: input.endpoint,
        p256dhKey: input.p256dhKey,
        authKey: input.authKey,
        userAgent: input.userAgent,
        createdAt: now,
        lastUsedAt: now,
      });
      return id;
    },

    async listByUser(userId: string) {
      return db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
    },

    async deleteByIdForUser(id: string, userId: string): Promise<boolean> {
      const res = await db
        .delete(pushSubscriptions)
        .where(and(eq(pushSubscriptions.id, id), eq(pushSubscriptions.userId, userId)));
      // D1 .returning() not used; check if row existed
      return (res as { meta?: { changes?: number } }).meta?.changes !== 0;
    },

    async deleteByEndpoint(endpoint: string): Promise<void> {
      await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, endpoint));
    },

    async touchLastUsed(id: string): Promise<void> {
      await db
        .update(pushSubscriptions)
        .set({ lastUsedAt: Date.now() })
        .where(eq(pushSubscriptions.id, id));
    },
  };
}

export type PushRepo = ReturnType<typeof createPushRepo>;
```

- [ ] **Step 5: Run tests, verify pass**

Run: `pnpm --filter @crm/api test push/__tests__/repo`
Expected: PASS (3 tests).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/push/types.ts apps/api/src/modules/push/repo.ts apps/api/src/modules/push/__tests__/repo.test.ts
git commit -m "feat(push): add subscriptions repo with upsert/delete/touch"
```

---

### Task A5: Web Push sender — library spike

**This is the highest-risk task. Budget 1 day. If neither candidate works, escalate.**

**Files:**
- Create: `apps/api/src/modules/push/sender.ts`
- Create: `apps/api/src/modules/push/__tests__/sender.test.ts`
- Modify: `apps/api/package.json` (add chosen dep)

- [ ] **Step 1: Spike — try `@negrel/webpush` first**

Run: `pnpm --filter @crm/api add @negrel/webpush` (or whatever package name the maintained Workers-compatible fork uses; verify on npm).

Write a tiny scratch script that imports the lib and calls its send function with a fake endpoint. Goal: confirm it imports cleanly inside Workers (no `node:crypto` errors). Run via `wrangler dev` and hit a temporary route.

- If import works → use it. Skip step 2.
- If import fails (Node-crypto deps) → uninstall and proceed to step 2.

```bash
pnpm --filter @crm/api remove @negrel/webpush  # if it didn't work
```

- [ ] **Step 2: Fallback — hand-rolled VAPID + AES-GCM (RFC 8291)**

Implement using only Web Crypto. Reference: [RFC 8291](https://datatracker.ietf.org/doc/html/rfc8291). The implementation needs:

1. **VAPID JWT signing**: ECDSA P-256, header `{alg:"ES256", typ:"JWT"}`, claims `{aud: <origin of endpoint>, exp: now+12h, sub: VAPID_SUBJECT}`. Sign with `subtle.sign`.
2. **Payload encryption**: ECDH P-256 with subscriber's `p256dh` pubkey, HKDF-derived AES-GCM key, encrypt the JSON payload.
3. **HTTP POST** to `endpoint` with headers:
   - `Authorization: vapid t=<jwt>, k=<vapid_public_b64url>`
   - `Content-Encoding: aes128gcm`
   - `TTL: 60`
   - Body: encrypted bytes
4. **Response handling**: 201/202 = success; 404/410 = subscription dead (caller deletes); 5xx = transient.

This is non-trivial — allow up to a full day. There are several reference implementations on GitHub (search "webpush cloudflare workers") — adapt rather than write from scratch.

- [ ] **Step 3: Write sender contract test (works for either implementation)**

Create `apps/api/src/modules/push/__tests__/sender.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { createSender } from '../sender.js';

describe('push sender', () => {
  it('returns "ok" on 201', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status: 201 }));
    const sender = createSender({
      vapidPublicKey: 'BLah...', // fixture
      vapidPrivateKey: '...',
      vapidSubject: 'mailto:test@example.com',
      fetch: fetchMock,
    });
    const result = await sender.send(
      {
        endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
        p256dhKey: '<valid base64 p256 pubkey fixture>',
        authKey: '<valid base64 auth fixture>',
      },
      { title: 'Hi', body: 'Test' },
    );
    expect(result.status).toBe('ok');
  });

  it('returns "gone" on 404 and 410', async () => {
    for (const status of [404, 410]) {
      const fetchMock = vi.fn().mockResolvedValue(new Response(null, { status }));
      const sender = createSender({ /* ...same... */ fetch: fetchMock });
      const result = await sender.send(/* ... */);
      expect(result.status).toBe('gone');
    }
  });

  it('returns "error" on 5xx', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('boom', { status: 503 }));
    const sender = createSender({ /* ... */ fetch: fetchMock });
    const result = await sender.send(/* ... */);
    expect(result.status).toBe('error');
  });
});
```

(Use real P-256 / auth key fixtures generated by Web Crypto in a beforeAll.)

- [ ] **Step 4: Implement the sender to make tests pass**

Create `apps/api/src/modules/push/sender.ts` with the chosen implementation (lib wrapper or hand-rolled). Export shape:

```ts
export interface SenderConfig {
  vapidPublicKey: string;
  vapidPrivateKey: string;
  vapidSubject: string;
  /** Injectable for tests. Defaults to globalThis.fetch. */
  fetch?: typeof fetch;
}

export interface SubscriptionTarget {
  endpoint: string;
  p256dhKey: string;
  authKey: string;
}

export type SendResult =
  | { status: 'ok' }
  | { status: 'gone' } // 404/410
  | { status: 'error'; httpStatus: number; body?: string };

export function createSender(config: SenderConfig) {
  const fetchFn = config.fetch ?? fetch;
  return {
    async send(target: SubscriptionTarget, payload: { title: string; body: string; deepLinkUrl?: string; tag?: string }): Promise<SendResult> {
      // VAPID JWT, encrypt payload, POST to target.endpoint
      // Map response: 2xx → ok, 404/410 → gone, else → error
    },
  };
}

export type Sender = ReturnType<typeof createSender>;
```

- [ ] **Step 5: Run sender tests until green**

Run: `pnpm --filter @crm/api test push/__tests__/sender`
Expected: all 3 (or more) pass.

- [ ] **Step 6: Smoke test against a real device (manual)**

This step is not automatable. From your machine:
1. In a browser on a phone (Android Chrome easiest), navigate to `localhost:5173` over a tunnel (use `cloudflared tunnel` or `ngrok`).
2. Run a temporary handler in the API that calls `sender.send()` with a real subscription captured from the browser console.
3. Confirm the notification appears.
4. Remove the temporary handler before committing.

If smoke test fails, debug the encryption / VAPID JWT format. Common issues: wrong base64 (must be URL-safe, unpadded), wrong content-encoding header, wrong endpoint origin in `aud` claim.

- [ ] **Step 7: Commit**

```bash
git add apps/api/package.json apps/api/src/modules/push/sender.ts apps/api/src/modules/push/__tests__/sender.test.ts pnpm-lock.yaml
git commit -m "feat(push): add Workers-compatible Web Push sender"
```

---

### Task A6: Push fan-out service

**Files:**
- Create: `apps/api/src/modules/push/service.ts`
- Create: `apps/api/src/modules/push/__tests__/service.test.ts`

- [ ] **Step 1: Write the failing service test**

Create `apps/api/src/modules/push/__tests__/service.test.ts`:

```ts
import { describe, it, expect, vi } from 'vitest';
import { setupTestApp } from '../../../test/helpers/setup.js';
import { createPushService } from '../service.js';
import { createPushRepo } from '../repo.js';

describe('pushService.notifyUser', () => {
  it('skips when user has push_enabled=false', async () => {
    const { db, seeds } = await setupTestApp();
    // disable push for user 0
    await db.run(`UPDATE users SET push_enabled = 0 WHERE id = '${seeds.users[0].id}'`);
    const sender = { send: vi.fn() };
    const service = createPushService({ db, sender });

    await service.notifyUser(seeds.users[0].id, { title: 'Hi', body: 'No push' });
    expect(sender.send).not.toHaveBeenCalled();
  });

  it('fans out to all subscriptions of an enabled user', async () => {
    const { db, seeds } = await setupTestApp();
    const repo = createPushRepo(db);
    await repo.upsert({ userId: seeds.users[0].id, endpoint: 'https://e/1', p256dhKey: 'p', authKey: 'a', userAgent: null });
    await repo.upsert({ userId: seeds.users[0].id, endpoint: 'https://e/2', p256dhKey: 'p', authKey: 'a', userAgent: null });
    const sender = { send: vi.fn().mockResolvedValue({ status: 'ok' }) };
    const service = createPushService({ db, sender });

    await service.notifyUser(seeds.users[0].id, { title: 'Hi', body: 'Hello' });
    expect(sender.send).toHaveBeenCalledTimes(2);
  });

  it('deletes subscription when sender returns "gone"', async () => {
    const { db, seeds } = await setupTestApp();
    const repo = createPushRepo(db);
    await repo.upsert({ userId: seeds.users[0].id, endpoint: 'https://e/dead', p256dhKey: 'p', authKey: 'a', userAgent: null });
    const sender = { send: vi.fn().mockResolvedValue({ status: 'gone' }) };
    const service = createPushService({ db, sender });

    await service.notifyUser(seeds.users[0].id, { title: 'Hi', body: 'Hello' });
    expect(await repo.listByUser(seeds.users[0].id)).toHaveLength(0);
  });

  it('does not throw when sender errors (best-effort)', async () => {
    const { db, seeds } = await setupTestApp();
    const repo = createPushRepo(db);
    await repo.upsert({ userId: seeds.users[0].id, endpoint: 'https://e/err', p256dhKey: 'p', authKey: 'a', userAgent: null });
    const sender = { send: vi.fn().mockRejectedValue(new Error('network')) };
    const service = createPushService({ db, sender });

    await expect(service.notifyUser(seeds.users[0].id, { title: 'x', body: 'y' })).resolves.not.toThrow();
  });
});
```

- [ ] **Step 2: Run test, verify failures**

Run: `pnpm --filter @crm/api test push/__tests__/service`
Expected: FAIL — `createPushService` not defined.

- [ ] **Step 3: Implement the service**

Create `apps/api/src/modules/push/service.ts`:

```ts
import { eq } from 'drizzle-orm';
import { users } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import { createPushRepo } from './repo.js';
import type { Sender } from './sender.js';
import type { PushPayload } from './types.js';

export interface PushServiceDeps {
  db: AppDb;
  sender: Pick<Sender, 'send'>;
}

export function createPushService(deps: PushServiceDeps) {
  const repo = createPushRepo(deps.db);
  return {
    /** Best-effort fan-out. Never throws. Caller should wrap in ctx.waitUntil(). */
    async notifyUser(userId: string, payload: PushPayload): Promise<void> {
      try {
        const user = await deps.db.query.users.findFirst({ where: eq(users.id, userId) });
        if (!user || !user.pushEnabled || !user.active) return;

        const subs = await repo.listByUser(userId);
        await Promise.all(
          subs.map(async (sub) => {
            try {
              const result = await deps.sender.send(
                { endpoint: sub.endpoint, p256dhKey: sub.p256dhKey, authKey: sub.authKey },
                payload,
              );
              if (result.status === 'gone') {
                await repo.deleteByEndpoint(sub.endpoint);
              } else if (result.status === 'ok') {
                await repo.touchLastUsed(sub.id);
              }
              // 'error' → log only, no retry
            } catch (err) {
              console.error('push send failed', { userId, endpoint: sub.endpoint, err });
            }
          }),
        );
      } catch (err) {
        console.error('pushService.notifyUser failed', { userId, err });
      }
    },
  };
}

export type PushService = ReturnType<typeof createPushService>;
```

- [ ] **Step 4: Run tests until green**

Run: `pnpm --filter @crm/api test push/__tests__/service`
Expected: 4 tests PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/push/service.ts apps/api/src/modules/push/__tests__/service.test.ts
git commit -m "feat(push): add fan-out service that prunes dead subscriptions"
```

---

### Task A7: Push API routes

**Files:**
- Create: `apps/api/src/modules/push/routes.ts`
- Create: `apps/api/src/modules/push/__tests__/routes.test.ts`
- Modify: `apps/api/src/app.ts`

- [ ] **Step 1: Write the failing routes test**

Create `apps/api/src/modules/push/__tests__/routes.test.ts`. Follow the pattern in existing route tests (`apps/api/src/modules/leads/__tests__/routes.test.ts`):

```ts
import { describe, it, expect } from 'vitest';
import { setupTestApp, loginAs } from '../../../test/helpers/setup.js';

describe('push routes', () => {
  it('POST /push/subscribe upserts a subscription', async () => {
    const { app, env, seeds } = await setupTestApp();
    const cookie = await loginAs(app, env, seeds.users[0]);
    const res = await app.request('/api/v1/push/subscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        endpoint: 'https://fcm.example/abc',
        keys: { p256dh: 'p', auth: 'a' },
        userAgent: 'iPhone Safari',
      }),
    }, env);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.id).toBeDefined();
  });

  it('DELETE /push/subscribe/:id removes only own subscription', async () => {
    const { app, env, seeds } = await setupTestApp();
    const cookieA = await loginAs(app, env, seeds.users[0]);
    const cookieB = await loginAs(app, env, seeds.users[1]);

    // user A subscribes
    const sub = await app.request('/api/v1/push/subscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json', cookie: cookieA },
      body: JSON.stringify({ endpoint: 'https://e/x', keys: { p256dh: 'p', auth: 'a' } }),
    }, env);
    const { data: { id } } = await sub.json();

    // user B tries to delete A's subscription
    const fail = await app.request(`/api/v1/push/subscribe/${id}`, {
      method: 'DELETE',
      headers: { cookie: cookieB },
    }, env);
    expect(fail.status).toBe(404); // scoped delete returns 404 on cross-user

    // user A deletes own — succeeds
    const ok = await app.request(`/api/v1/push/subscribe/${id}`, {
      method: 'DELETE',
      headers: { cookie: cookieA },
    }, env);
    expect(ok.status).toBe(200);
  });

  it('POST /push/test is admin-only', async () => {
    const { app, env, seeds } = await setupTestApp();
    const saleUser = seeds.users.find((u) => u.role === 'sale')!;
    const cookieSale = await loginAs(app, env, saleUser);
    const res = await app.request('/api/v1/push/test', { method: 'POST', headers: { cookie: cookieSale } }, env);
    expect(res.status).toBe(403);
  });

  it('rejects subscribe when not authenticated', async () => {
    const { app, env } = await setupTestApp();
    const res = await app.request('/api/v1/push/subscribe', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ endpoint: 'x', keys: { p256dh: 'p', auth: 'a' } }),
    }, env);
    expect(res.status).toBe(401);
  });
});
```

- [ ] **Step 2: Run test, expect failures**

Run: `pnpm --filter @crm/api test push/__tests__/routes`
Expected: FAIL — routes not mounted.

- [ ] **Step 3: Implement routes**

Create `apps/api/src/modules/push/routes.ts`:

```ts
import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth, requireRole } from '../../middleware/auth.js'; // verify exact path/names match codebase
import { getDb } from '../../lib/db.js';
import { AppError } from '../../lib/errors.js';
import { createPushRepo } from './repo.js';
import { createPushService } from './service.js';
import { createSender } from './sender.js';

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
  userAgent: z.string().nullish(),
});

export const pushRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

pushRoutes.use('*', requireAuth);

pushRoutes.post('/subscribe', async (c) => {
  const user = c.get('user')!;
  const body = subscribeSchema.parse(await c.req.json());
  const repo = createPushRepo(getDb(c.env));
  const id = await repo.upsert({
    userId: user.id,
    endpoint: body.endpoint,
    p256dhKey: body.keys.p256dh,
    authKey: body.keys.auth,
    userAgent: body.userAgent ?? c.req.header('user-agent') ?? null,
  });
  return c.json({ data: { id } });
});

pushRoutes.delete('/subscribe/:id', async (c) => {
  const user = c.get('user')!;
  const id = c.req.param('id');
  const repo = createPushRepo(getDb(c.env));
  const deleted = await repo.deleteByIdForUser(id, user.id);
  if (!deleted) throw new AppError('not_found', 'Subscription not found', 404);
  return c.json({ data: { ok: true } });
});

pushRoutes.post('/test', requireRole(['super_admin', 'admin']), async (c) => {
  const user = c.get('user')!;
  const sender = createSender({
    vapidPublicKey: c.env.VAPID_PUBLIC_KEY,
    vapidPrivateKey: c.env.VAPID_PRIVATE_KEY,
    vapidSubject: c.env.VAPID_SUBJECT,
  });
  const service = createPushService({ db: getDb(c.env), sender });
  await service.notifyUser(user.id, {
    title: 'Test thông báo',
    body: 'Nếu bạn thấy thông báo này, push đang hoạt động.',
    deepLinkUrl: '/',
  });
  return c.json({ data: { ok: true } });
});
```

(Adjust imports for `requireAuth`, `requireRole`, `AppError`, `getDb` to match the actual exports in this codebase. Check `apps/api/src/middleware/` and `apps/api/src/lib/`.)

- [ ] **Step 4: Mount routes in app.ts**

In `apps/api/src/app.ts`, import and mount:

```ts
import { pushRoutes } from './modules/push/routes.js';
// ...
app.route('/api/v1/push', pushRoutes);
```

Place above the catch-all `app.route('/api/v1', catalogRoutes)`.

- [ ] **Step 5: Run tests until green**

Run: `pnpm --filter @crm/api test push/__tests__/routes`
Expected: all 4 PASS.

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/push/routes.ts apps/api/src/modules/push/__tests__/routes.test.ts apps/api/src/app.ts
git commit -m "feat(push): add subscribe/unsubscribe/test endpoints"
```

---

### Task A8: User push toggle endpoint

**Files:**
- Modify: `apps/api/src/modules/users/routes.ts`
- Modify: `apps/api/src/modules/users/service.ts`
- Modify: `apps/api/src/modules/users/repo.ts`
- Modify or Create: `apps/api/src/modules/users/__tests__/routes.test.ts`

- [ ] **Step 1: Write a failing test for the toggle endpoint**

Add to existing users routes test file (or create one), a test that:

```ts
it('PATCH /me/push-enabled toggles users.push_enabled', async () => {
  const { app, env, seeds } = await setupTestApp();
  const cookie = await loginAs(app, env, seeds.users[0]);
  const res = await app.request('/api/v1/users/me/push-enabled', {
    method: 'PATCH',
    headers: { 'content-type': 'application/json', cookie },
    body: JSON.stringify({ enabled: false }),
  }, env);
  expect(res.status).toBe(200);

  const me = await app.request('/api/v1/users/me', { headers: { cookie } }, env);
  const body = await me.json();
  expect(body.data.pushEnabled).toBe(false);
});
```

- [ ] **Step 2: Run test, expect failure**

- [ ] **Step 3: Implement repo + service + route**

In `users/repo.ts`, add:

```ts
async updatePushEnabled(userId: string, enabled: boolean): Promise<void> {
  await db.update(users).set({ pushEnabled: enabled, updatedAt: Date.now() }).where(eq(users.id, userId));
},
```

In `users/service.ts`, add a thin wrapper.

In `users/routes.ts`, add:

```ts
const togglePushSchema = z.object({ enabled: z.boolean() });
usersRoutes.patch('/me/push-enabled', requireAuth, async (c) => {
  const user = c.get('user')!;
  const { enabled } = togglePushSchema.parse(await c.req.json());
  await usersService.updatePushEnabled(user.id, enabled);
  return c.json({ data: { ok: true } });
});
```

Also ensure the existing `GET /users/me` endpoint includes `pushEnabled` in its response. If it doesn't, add it.

- [ ] **Step 4: Run test until green**

- [ ] **Step 5: Commit**

```bash
git add apps/api/src/modules/users/
git commit -m "feat(users): add /me/push-enabled toggle endpoint"
```

---

### Task A9: Wire push fan-out into lead events

**Files:**
- Modify: `apps/api/src/modules/leads/events.ts`
- Modify: `apps/api/src/modules/leads/service.ts` (pass executionCtx into LeadEventContext)
- Modify: `apps/api/src/modules/leads/__tests__/events.test.ts` (or similar)

- [ ] **Step 1: Extend LeadEventContext to carry executionCtx + push service**

In `apps/api/src/modules/leads/events.ts`:

```ts
export interface LeadEventContext {
  db: AppDb;
  actorId: string;
  appUrl?: string;
  /** Cloudflare Workers ExecutionContext for fire-and-forget push fan-out. Optional in tests. */
  executionCtx?: { waitUntil(promise: Promise<unknown>): void };
  /** Push service factory output. Optional in tests; defaults to no-op. */
  pushService?: { notifyUser(userId: string, payload: PushPayload): Promise<void> };
}
```

Import `PushPayload` from `../push/types.js`.

- [ ] **Step 2: Add push fan-out call after each `repo.insert(...)` Telegram enqueue**

For each event function that targets a specific user (e.g., `emitLeadAssigned` enqueues a DM to the sale), after the `repo.insert` call, add:

```ts
// emitLeadAssigned — after the DM enqueue:
if (sale.telegramChatId && ctx.pushService) {
  const deepLinkUrl = `/leads/${lead.id}`; // verify route shape against router.tsx
  const promise = ctx.pushService.notifyUser(assignedToUserId, {
    title: 'Lead mới được giao',
    body: `${leadInfo.customerName} — ${leadInfo.customerPhone}`,
    deepLinkUrl,
    tag: `lead-assigned-${lead.id}`,
  });
  ctx.executionCtx?.waitUntil(promise);
}
```

Repeat for `emitLeadPurchased` (notify CEO + sale on celebration) and `emitLeadMerged`. Use the lead-specific user IDs.

**Important:** push call must be after the Telegram enqueue, not before. If push throws (it shouldn't — service catches), Telegram still works.

- [ ] **Step 3: Update the call sites in service.ts**

In `apps/api/src/modules/leads/service.ts`, the routes that build `LeadEventContext` need to pass `executionCtx` and `pushService`. Look at how routes pass `c.executionCtx` (Hono context) — likely via `c.executionCtx`. Build the push service once per request:

```ts
import { createPushService } from '../push/service.js';
import { createSender } from '../push/sender.js';

// Wherever LeadEventContext is built:
const sender = createSender({
  vapidPublicKey: env.VAPID_PUBLIC_KEY,
  vapidPrivateKey: env.VAPID_PRIVATE_KEY,
  vapidSubject: env.VAPID_SUBJECT,
});
const pushService = createPushService({ db, sender });
const ctx: LeadEventContext = { db, actorId, appUrl, executionCtx: c.executionCtx, pushService };
```

Trace each call site that constructs a `LeadEventContext` and update accordingly.

- [ ] **Step 4: Add an integration test**

In the leads events test file, add a test that asserts `pushService.notifyUser` is called with the right args when a lead is assigned. Use a vi.fn mock for `pushService`.

- [ ] **Step 5: Run all API tests**

Run: `pnpm --filter @crm/api test`
Expected: all PASS, including pre-existing tests (no regressions).

- [ ] **Step 6: Commit**

```bash
git add apps/api/src/modules/leads/
git commit -m "feat(leads): emit Web Push alongside Telegram on lead events"
```

---

## Phase B: Frontend PWA Foundation

### Task B1: Install vite-plugin-pwa and configure

**Files:**
- Modify: `apps/web/package.json`
- Modify: `apps/web/vite.config.ts`
- Modify: `apps/web/index.html`
- Delete: `apps/web/public/site.webmanifest`

- [ ] **Step 1: Install plugin**

Run: `pnpm --filter @crm/web add -D vite-plugin-pwa workbox-window`

- [ ] **Step 2: Configure vite.config.ts**

Modify `apps/web/vite.config.ts`:

```ts
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false, // we register manually in main.tsx to control the prompt
      includeAssets: ['favicon.ico', 'favicon-16x16.png', 'favicon-32x32.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'CRM VinFast Việt Hùng',
        short_name: 'CRM Việt Hùng',
        description: 'Hệ thống quản lý khách hàng VinFast Việt Hùng',
        theme_color: '#0a0a0a', // TODO: match actual app header color
        background_color: '#ffffff',
        display: 'standalone',
        orientation: 'portrait',
        scope: '/',
        start_url: '/',
        lang: 'vi',
        icons: [
          { src: '/icon-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icon-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: '/icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
        navigateFallback: '/index.html',
        // CRITICAL: do not intercept /api/*
        navigateFallbackDenylist: [/^\/api\//],
        runtimeCaching: [
          {
            urlPattern: /^\/api\//,
            handler: 'NetworkOnly', // explicit: never cache API
          },
          {
            urlPattern: /\.(png|jpg|jpeg|svg|webp)$/,
            handler: 'StaleWhileRevalidate',
            options: { cacheName: 'images', expiration: { maxEntries: 100, maxAgeSeconds: 7 * 24 * 60 * 60 } },
          },
        ],
      },
      devOptions: {
        enabled: false, // dev mode SW disabled to avoid debugging confusion
      },
    }),
  ],
  resolve: {
    alias: { '@': path.resolve(__dirname, './src') },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': { target: 'http://localhost:8787', changeOrigin: true },
    },
  },
});
```

- [ ] **Step 3: Update index.html**

In `apps/web/index.html`:
- Change viewport meta to: `<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />`
- Remove the static `<link rel="manifest" href="/site.webmanifest" />` line (the plugin injects its own).
- Keep the favicon and apple-touch-icon links.

- [ ] **Step 4: Delete the old static manifest**

Run: `rm apps/web/public/site.webmanifest`

- [ ] **Step 5: Verify build succeeds and SW is generated**

Run: `pnpm --filter @crm/web build`
Expected: build succeeds; output includes `dist/sw.js`, `dist/manifest.webmanifest`, `dist/registerSW.js`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/
git commit -m "feat(web): add vite-plugin-pwa with offline app shell + manifest"
```

---

### Task B2: Mobile UX foundation (safe-area + overscroll)

**Files:**
- Modify: `apps/web/src/styles/index.css` (or main CSS file — find via `grep -r "@tailwind" apps/web/src`)
- Modify: `apps/web/src/components/layout/AppShell.tsx` (apply safe-area to header/nav)

- [ ] **Step 1: Add safe-area + overscroll utilities to CSS**

In the main CSS file, after the Tailwind directives:

```css
/* PWA mobile safe-area + scroll behavior */
html, body {
  overscroll-behavior-y: contain;
}

@supports (padding: env(safe-area-inset-top)) {
  .safe-top { padding-top: env(safe-area-inset-top); }
  .safe-bottom { padding-bottom: env(safe-area-inset-bottom); }
  .safe-left { padding-left: env(safe-area-inset-left); }
  .safe-right { padding-right: env(safe-area-inset-right); }
}
```

- [ ] **Step 2: Apply `.safe-top` to AppShell header and `.safe-bottom` to any fixed footer**

Inspect `apps/web/src/components/layout/AppShell.tsx` and add the classes to the appropriate elements. If there's no fixed footer, only apply `.safe-top` to the top header.

- [ ] **Step 3: Manual smoke test in mobile-emulation**

Run: `pnpm dev`
Open Chrome DevTools → toggle device toolbar → iPhone 14 Pro. Verify the header doesn't sit under the notch area (you'll see proper padding).

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/styles/ apps/web/src/components/layout/AppShell.tsx apps/web/index.html
git commit -m "feat(web): add safe-area insets and overscroll containment for mobile"
```

---

### Task B3: SW registration + UpdateAvailableToast

**Files:**
- Create: `apps/web/src/components/pwa/UpdateAvailableToast.tsx`
- Modify: `apps/web/src/main.tsx`

- [ ] **Step 1: Create the toast component**

```tsx
// apps/web/src/components/pwa/UpdateAvailableToast.tsx
import { useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/button';

export function UpdateAvailableToast() {
  const [dismissed, setDismissed] = useState(false);
  const { needRefresh: [needRefresh], updateServiceWorker } = useRegisterSW({
    onRegisterError(error) {
      console.error('SW registration failed', error);
    },
  });

  if (!needRefresh || dismissed) return null;

  return (
    <div className="fixed bottom-4 left-4 right-4 z-50 mx-auto max-w-md rounded-lg border bg-background p-4 shadow-lg">
      <p className="text-sm font-medium">Có bản mới của ứng dụng</p>
      <p className="mt-1 text-xs text-muted-foreground">Tải lại để dùng phiên bản mới nhất.</p>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={() => updateServiceWorker(true)}>Tải lại</Button>
        <Button size="sm" variant="outline" onClick={() => setDismissed(true)}>Để sau</Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Mount in main.tsx (or root layout)**

Add `<UpdateAvailableToast />` to the root render tree in `apps/web/src/main.tsx` (or in `<AppShell />` if all authenticated routes share that — pick whichever is mounted on every page).

- [ ] **Step 3: Add type reference for vite-plugin-pwa virtual modules**

Create or extend `apps/web/src/vite-env.d.ts`:

```ts
/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/react" />
```

- [ ] **Step 4: Verify typecheck and build pass**

Run: `pnpm --filter @crm/web typecheck && pnpm --filter @crm/web build`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/components/pwa/ apps/web/src/main.tsx apps/web/src/vite-env.d.ts
git commit -m "feat(web): register SW with manual update prompt UX"
```

---

## Phase C: Frontend Push Subscription

### Task C1: VAPID public key env wiring

**Files:**
- Modify: `apps/web/src/env.ts`
- Modify: `apps/web/.env.example` (create if missing)

- [ ] **Step 1: Read VITE_VAPID_PUBLIC_KEY from env**

In `apps/web/src/env.ts`, add:

```ts
export const VAPID_PUBLIC_KEY = import.meta.env.VITE_VAPID_PUBLIC_KEY ?? '';
```

- [ ] **Step 2: Document in .env.example**

Create `apps/web/.env.example` (or update existing) with:

```
VITE_API_BASE=/api/v1
VITE_VAPID_PUBLIC_KEY=
```

- [ ] **Step 3: Add the dev key to local `.env`**

Locally (do not commit), set `VITE_VAPID_PUBLIC_KEY` in `apps/web/.env` to the value from Task A3. Restart dev server.

- [ ] **Step 4: Commit (env.ts + .env.example only)**

```bash
git add apps/web/src/env.ts apps/web/.env.example
git commit -m "feat(web): add VITE_VAPID_PUBLIC_KEY env var"
```

---

### Task C2: Platform detection + subscription helpers

**Files:**
- Create: `apps/web/src/lib/push/platform.ts`
- Create: `apps/web/src/lib/push/subscription.ts`
- Create: `apps/web/src/lib/push/__tests__/platform.test.ts`

- [ ] **Step 1: Write platform detection tests**

Create `apps/web/src/lib/push/__tests__/platform.test.ts`:

```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { isIOS, isStandalone, isPushSupported, getIOSVersion } from '../platform.js';

afterEach(() => vi.unstubAllGlobals());

describe('platform detection', () => {
  it('detects iOS', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_4 like Mac OS X)' });
    expect(isIOS()).toBe(true);
  });

  it('detects non-iOS', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Linux; Android 13)' });
    expect(isIOS()).toBe(false);
  });

  it('parses iOS version', () => {
    vi.stubGlobal('navigator', { userAgent: 'iPhone OS 16_4_1' });
    expect(getIOSVersion()).toEqual({ major: 16, minor: 4 });
  });

  it('isPushSupported requires standalone on iOS', () => {
    vi.stubGlobal('navigator', { userAgent: 'iPhone OS 16_4', serviceWorker: {} });
    vi.stubGlobal('window', { matchMedia: () => ({ matches: false }), PushManager: {}, Notification: {} });
    expect(isPushSupported()).toBe(false); // not standalone
  });
});
```

- [ ] **Step 2: Run, expect failure**

Run: `pnpm --filter @crm/web test push/__tests__/platform`
Expected: FAIL.

- [ ] **Step 3: Implement platform.ts**

```ts
// apps/web/src/lib/push/platform.ts
export function isIOS(): boolean {
  return /iPad|iPhone|iPod/.test(navigator.userAgent);
}

export function isAndroid(): boolean {
  return /Android/.test(navigator.userAgent);
}

export function getIOSVersion(): { major: number; minor: number } | null {
  const match = navigator.userAgent.match(/OS (\d+)_(\d+)/);
  if (!match) return null;
  return { major: parseInt(match[1], 10), minor: parseInt(match[2], 10) };
}

export function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  // iOS uses navigator.standalone; everyone else uses display-mode media query
  // @ts-expect-error iOS-only legacy property
  if (typeof navigator.standalone === 'boolean') return navigator.standalone;
  return window.matchMedia('(display-mode: standalone)').matches;
}

/**
 * Web Push is supported here, given the platform's quirks.
 * iOS: requires 16.4+, must be in standalone mode.
 * Others: needs ServiceWorker + PushManager + Notification APIs.
 */
export function isPushSupported(): boolean {
  if (typeof window === 'undefined') return false;
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    return false;
  }
  if (isIOS()) {
    const v = getIOSVersion();
    if (!v || v.major < 16 || (v.major === 16 && v.minor < 4)) return false;
    if (!isStandalone()) return false;
  }
  return true;
}
```

- [ ] **Step 4: Run tests until green**

- [ ] **Step 5: Implement subscription.ts (no tests — thin wrapper around browser API)**

```ts
// apps/web/src/lib/push/subscription.ts
import { api } from '@/lib/api';
import { VAPID_PUBLIC_KEY } from '@/env';

const STORAGE_KEY = 'pushSubscriptionId';

function urlBase64ToUint8Array(b64: string): Uint8Array {
  const padding = '='.repeat((4 - (b64.length % 4)) % 4);
  const base64 = (b64 + padding).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const arr = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) arr[i] = raw.charCodeAt(i);
  return arr;
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

export async function subscribeToPush(): Promise<{ id: string } | null> {
  if (!VAPID_PUBLIC_KEY) {
    console.error('VITE_VAPID_PUBLIC_KEY not set');
    return null;
  }
  const reg = await navigator.serviceWorker.ready;
  const sub = await reg.pushManager.subscribe({
    userVisibleOnly: true, // mandatory for iOS
    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
  });
  const p256dh = sub.getKey('p256dh');
  const auth = sub.getKey('auth');
  if (!p256dh || !auth) throw new Error('subscription missing keys');

  const res = await api.post<{ data: { id: string } }>('/push/subscribe', {
    endpoint: sub.endpoint,
    keys: { p256dh: arrayBufferToBase64(p256dh), auth: arrayBufferToBase64(auth) },
    userAgent: navigator.userAgent,
  });
  localStorage.setItem(STORAGE_KEY, res.data.id);
  return { id: res.data.id };
}

export async function unsubscribeFromPush(): Promise<void> {
  const id = localStorage.getItem(STORAGE_KEY);
  if (id) {
    try { await api.delete(`/push/subscribe/${id}`); } catch (e) { console.error('push unsubscribe DELETE failed', e); }
    localStorage.removeItem(STORAGE_KEY);
  }
  try {
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription();
    if (sub) await sub.unsubscribe();
  } catch (e) {
    console.error('browser-side unsubscribe failed', e);
  }
}

export function getStoredSubscriptionId(): string | null {
  return localStorage.getItem(STORAGE_KEY);
}
```

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/lib/push/
git commit -m "feat(web): add push platform detection and subscription helpers"
```

---

### Task C3: PushPermissionPrompt component

**Files:**
- Create: `apps/web/src/components/pwa/PushPermissionPrompt.tsx`

- [ ] **Step 1: Implement the component**

```tsx
// apps/web/src/components/pwa/PushPermissionPrompt.tsx
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Bell } from 'lucide-react';
import { isPushSupported, isIOS, isStandalone } from '@/lib/push/platform';
import { subscribeToPush, getStoredSubscriptionId } from '@/lib/push/subscription';

const STORAGE_KEY = 'pushPromptState'; // 'asked' | 'granted' | 'denied' | absent

export function PushPermissionPrompt() {
  const [shouldShow, setShouldShow] = useState(false);

  useEffect(() => {
    // Only show if: supported, not yet asked, no existing subscription
    if (!isPushSupported()) return;
    if (Notification.permission === 'granted' && getStoredSubscriptionId()) return;
    if (Notification.permission === 'denied') return;
    if (localStorage.getItem(STORAGE_KEY)) return;

    // Delay 10s to avoid spamming on first open
    const t = setTimeout(() => setShouldShow(true), 10_000);
    return () => clearTimeout(t);
  }, []);

  if (!shouldShow) {
    // Special case: iOS Safari (not standalone) — show install hint instead
    if (isIOS() && !isStandalone() && !localStorage.getItem('iosInstallHintDismissed')) {
      return <IOSInstallHint />;
    }
    return null;
  }

  const onAccept = async () => {
    const perm = await Notification.requestPermission();
    if (perm === 'granted') {
      try {
        await subscribeToPush();
        localStorage.setItem(STORAGE_KEY, 'granted');
      } catch (e) {
        console.error('subscribe failed', e);
      }
    } else {
      localStorage.setItem(STORAGE_KEY, 'denied');
    }
    setShouldShow(false);
  };

  const onDismiss = () => {
    localStorage.setItem(STORAGE_KEY, 'asked');
    setShouldShow(false);
  };

  return (
    <div className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-md rounded-lg border bg-background p-4 shadow-lg">
      <div className="flex items-start gap-3">
        <Bell className="mt-0.5 h-5 w-5 text-primary" />
        <div className="flex-1">
          <p className="text-sm font-medium">Bật thông báo đẩy?</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Nhận thông báo về lead mới ngay cả khi đóng app.
          </p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={onAccept}>Bật</Button>
        <Button size="sm" variant="outline" onClick={onDismiss}>Để sau</Button>
      </div>
    </div>
  );
}

function IOSInstallHint() {
  return (
    <div className="fixed bottom-4 left-4 right-4 z-40 mx-auto max-w-md rounded-lg border bg-background p-4 shadow-lg">
      <p className="text-sm font-medium">Cài app vào màn hình chính</p>
      <p className="mt-1 text-xs text-muted-foreground">
        Trên Safari, bấm nút <strong>Share</strong> (mũi tên hướng lên) ở thanh dưới, rồi chọn <strong>"Add to Home Screen"</strong>. Sau khi cài xong, mở lại app từ màn hình chính để bật thông báo.
      </p>
      <Button
        size="sm"
        variant="outline"
        className="mt-3"
        onClick={() => {
          localStorage.setItem('iosInstallHintDismissed', '1');
          window.location.reload();
        }}
      >
        Đã hiểu
      </Button>
    </div>
  );
}
```

- [ ] **Step 2: Mount inside AppShell (only for authenticated users)**

In `apps/web/src/components/layout/AppShell.tsx`, add `<PushPermissionPrompt />` near the bottom of the layout JSX.

- [ ] **Step 3: Manual smoke test**

Open Chrome on Android (or use desktop Chrome with mobile emulation), navigate to dev URL, log in, wait 10 seconds → banner appears → click "Bật" → permission prompt → grant → check Network tab for `POST /api/v1/push/subscribe` returning 200.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/components/pwa/PushPermissionPrompt.tsx apps/web/src/components/layout/AppShell.tsx
git commit -m "feat(web): add PushPermissionPrompt with iOS install hint"
```

---

### Task C4: InstallPrompt (Android beforeinstallprompt)

**Files:**
- Create: `apps/web/src/components/pwa/InstallPrompt.tsx`

- [ ] **Step 1: Implement**

```tsx
// apps/web/src/components/pwa/InstallPrompt.tsx
import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Download } from 'lucide-react';
import { isStandalone, isIOS } from '@/lib/push/platform';

interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const STORAGE_KEY = 'installPromptDismissed';

export function InstallPrompt() {
  const [event, setEvent] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    if (isStandalone() || isIOS()) return; // iOS handled by PushPermissionPrompt's IOSInstallHint
    if (localStorage.getItem(STORAGE_KEY)) return;

    const handler = (e: Event) => {
      e.preventDefault();
      setEvent(e as BeforeInstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  if (!event) return null;

  const onInstall = async () => {
    await event.prompt();
    const { outcome } = await event.userChoice;
    if (outcome === 'dismissed') localStorage.setItem(STORAGE_KEY, '1');
    setEvent(null);
  };

  const onDismiss = () => {
    localStorage.setItem(STORAGE_KEY, '1');
    setEvent(null);
  };

  return (
    <div className="fixed top-4 left-4 right-4 z-40 mx-auto max-w-md rounded-lg border bg-background p-4 shadow-lg">
      <div className="flex items-start gap-3">
        <Download className="mt-0.5 h-5 w-5 text-primary" />
        <div className="flex-1">
          <p className="text-sm font-medium">Cài app vào màn hình chính</p>
          <p className="mt-1 text-xs text-muted-foreground">Mở nhanh hơn, dùng full màn hình.</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <Button size="sm" onClick={onInstall}>Cài đặt</Button>
        <Button size="sm" variant="outline" onClick={onDismiss}>Bỏ qua</Button>
      </div>
    </div>
  );
}
```

- [ ] **Step 2: Mount in AppShell**

Add `<InstallPrompt />` near `<PushPermissionPrompt />` in `AppShell.tsx`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/components/pwa/InstallPrompt.tsx apps/web/src/components/layout/AppShell.tsx
git commit -m "feat(web): add InstallPrompt for Android beforeinstallprompt"
```

---

### Task C5: Settings page push toggle

**Files:**
- Modify: `apps/web/src/pages/SettingsPage.tsx`

- [ ] **Step 1: Add a per-user push toggle Card**

In `SettingsPage.tsx`, add a new Card section above or below the existing system settings:

```tsx
import { Switch } from '@/components/ui/switch'; // verify shadcn switch exists; if not, use Checkbox
// ...

const meQuery = useQuery({
  queryKey: ['me'],
  queryFn: () => api.get<{ data: { pushEnabled: boolean } }>('/users/me'),
});

const togglePushMut = useMutation({
  mutationFn: (enabled: boolean) => api.patch('/users/me/push-enabled', { enabled }),
  onSuccess: () => qc.invalidateQueries({ queryKey: ['me'] }),
});

// In JSX:
<Card className="p-4 md:p-6 space-y-4">
  <div className="flex items-center justify-between">
    <div>
      <Label>Nhận thông báo đẩy</Label>
      <p className="text-xs text-muted-foreground">Thông báo lead mới trên điện thoại.</p>
    </div>
    <Switch
      checked={meQuery.data?.data.pushEnabled ?? true}
      onCheckedChange={(v) => togglePushMut.mutate(v)}
    />
  </div>
</Card>
```

- [ ] **Step 2: Manual test**

Run `pnpm dev`, log in, go to Settings, toggle off → DB row should reflect `push_enabled=0`. Verify with `wrangler d1 execute crm_vfvh --local --command "SELECT username, push_enabled FROM users;"`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/pages/SettingsPage.tsx
git commit -m "feat(web): add push notification toggle to settings page"
```

---

### Task C6: Logout cleanup

**Files:**
- Modify: `apps/web/src/contexts/AuthContext.tsx` (or wherever `logout()` lives — locate via `grep -rn "logout" apps/web/src/contexts/`)

- [ ] **Step 1: Call unsubscribeFromPush before clearing session**

In the logout function, prepend:

```ts
import { unsubscribeFromPush } from '@/lib/push/subscription';

async function logout() {
  await unsubscribeFromPush().catch((e) => console.error('push cleanup on logout failed', e));
  // ... existing logout code
}
```

- [ ] **Step 2: Commit**

```bash
git add apps/web/src/contexts/
git commit -m "feat(web): clean up push subscription on logout"
```

---

### Task C7: Deep-link auth fallback

**Files:**
- Modify: `apps/web/src/pages/LoginPage.tsx`
- Modify: `apps/web/src/components/auth/ProtectedRoute.tsx` (or wherever unauthenticated users are redirected to login)

- [ ] **Step 1: Make ProtectedRoute pass current path as `?from=`**

When redirecting unauthenticated users to `/login`, append `?from=<current-pathname-and-search>`.

- [ ] **Step 2: In LoginPage, after successful login, redirect to `from` if present**

```tsx
import { useSearch } from '@tanstack/react-router';
// ...
const { from } = useSearch({ strict: false }) as { from?: string };

// after login success:
const target = from && from.startsWith('/') ? from : '/';
router.navigate({ to: target });
```

(Validate the `from` is same-origin / starts with `/` to prevent open-redirect.)

- [ ] **Step 3: Manual test**

Open the app at `/leads/some-id` while logged out → redirected to `/login?from=/leads/some-id` → log in → land on `/leads/some-id`.

- [ ] **Step 4: Commit**

```bash
git add apps/web/src/pages/LoginPage.tsx apps/web/src/components/auth/ProtectedRoute.tsx
git commit -m "feat(web): preserve deep-link path through login redirect"
```

---

### Task C8: SW push event handler

The Workbox-generated SW does not handle the `push` event by default. We need a custom SW or to extend the generated one.

**Files:**
- Create: `apps/web/src/sw-push.ts` (custom SW partial)
- Modify: `apps/web/vite.config.ts` (switch to `injectManifest` strategy if needed)

- [ ] **Step 1: Decide strategy**

The simplest path: switch the `VitePWA` plugin to `strategies: 'injectManifest'` and write a custom SW that imports Workbox + adds push handler. Alternative: use `additionalManifestEntries` + a separate SW. Pick injectManifest — it's standard.

- [ ] **Step 2: Create custom SW**

Create `apps/web/src/sw.ts`:

```ts
/// <reference lib="webworker" />
import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute, NavigationRoute } from 'workbox-routing';
import { StaleWhileRevalidate } from 'workbox-strategies';

declare const self: ServiceWorkerGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// SPA navigation fallback (excluding /api)
registerRoute(
  new NavigationRoute(
    async ({ event }) => {
      const cache = await caches.open('workbox-precache-v2');
      const response = await cache.match('/index.html');
      return response ?? fetch(event.request);
    },
    { denylist: [/^\/api\//] },
  ),
);

// Image cache
registerRoute(
  ({ request }) => request.destination === 'image',
  new StaleWhileRevalidate({ cacheName: 'images' }),
);

// === Push handler ===
self.addEventListener('push', (event) => {
  if (!event.data) return;
  const payload = event.data.json() as { title: string; body: string; deepLinkUrl?: string; tag?: string };
  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: '/icon-192x192.png',
      badge: '/icon-192x192.png',
      tag: payload.tag,
      data: { deepLinkUrl: payload.deepLinkUrl ?? '/' },
    }),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data as { deepLinkUrl?: string })?.deepLinkUrl ?? '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window' }).then((clients) => {
      // Focus existing tab if it's already on a same-origin path
      for (const client of clients) {
        if (client.url.includes(self.location.origin) && 'focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    }),
  );
});

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting();
});
```

- [ ] **Step 3: Update vite.config.ts**

Change the VitePWA config:

```ts
VitePWA({
  registerType: 'prompt',
  injectRegister: false,
  strategies: 'injectManifest',
  srcDir: 'src',
  filename: 'sw.ts',
  includeAssets: [...],
  manifest: { ... },
  injectManifest: {
    globPatterns: ['**/*.{js,css,html,ico,png,svg,woff2}'],
  },
}),
```

(Remove the previous `workbox: { ... }` block since `injectManifest` mode uses the source SW directly.)

- [ ] **Step 4: Verify build still works**

Run: `pnpm --filter @crm/web build`
Expected: build succeeds; `dist/sw.js` is now the bundled custom SW.

- [ ] **Step 5: Smoke test push end-to-end**

1. Run dev API + web servers.
2. On a phone or emulator, install the PWA, grant push.
3. Trigger a lead assignment to that user via the API or UI.
4. Confirm push notification appears with correct title/body.
5. Tap notification → app opens at `/leads/<id>`.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/sw.ts apps/web/vite.config.ts
git commit -m "feat(web): add custom SW with push + notificationclick handlers"
```

---

## Phase D: Verification & Documentation

### Task D1: Manual QA checklist document

**Files:**
- Create: `docs/manual-qa-pwa.md`

- [ ] **Step 1: Write the checklist**

Create `docs/manual-qa-pwa.md` with the checklist from the spec (the "Manual QA checklist" section). One markdown checklist, ready to copy-paste into release notes.

- [ ] **Step 2: Commit**

```bash
git add docs/manual-qa-pwa.md
git commit -m "docs: add manual QA checklist for PWA releases"
```

---

### Task D2: Final cross-cutting checks

- [ ] **Step 1: Run full test suite**

Run: `pnpm test && pnpm typecheck && pnpm lint`
Expected: all clean.

- [ ] **Step 2: Run a production build of the web app**

Run: `pnpm --filter @crm/web build`
Inspect `dist/`: confirm `sw.js`, `manifest.webmanifest`, all icons present. Open `dist/index.html` and search for `<link rel="manifest"` — it should be auto-injected.

- [ ] **Step 3: Lighthouse PWA audit (optional but recommended)**

Run the build via `pnpm --filter @crm/web preview`, open DevTools → Lighthouse → PWA category. Aim for green checkmarks on installability and PWA-optimized criteria. Fix any easy wins (e.g., missing meta tags).

- [ ] **Step 4: Run the manual QA checklist on a real Android device**

Follow `docs/manual-qa-pwa.md` step by step. Document any failures as new issues in your tracker.

- [ ] **Step 5: Run the manual QA checklist on a real iOS device (16.4+)**

Same as above. iOS has the most quirks — expect to find issues here. Common gotchas: standalone subscription requirement, notification permission grant flow.

- [ ] **Step 6: If all green, push and open PR**

```bash
git push -u origin <branch-name>
gh pr create --title "feat: PWA mobile app with offline shell + Web Push" --body-file - <<'EOF'
## Summary
- Adds installable PWA with `vite-plugin-pwa` and offline app-shell caching
- Adds Web Push (Android + iOS 16.4+) as a parallel notification channel alongside existing Telegram
- Per-user push toggle in Settings; logout cleans up subscriptions
- iOS install hint UX; Android `beforeinstallprompt` banner

## Test plan
- [ ] All API tests pass
- [ ] Web typecheck + lint clean
- [ ] Manual QA checklist (`docs/manual-qa-pwa.md`) executed on Android + iOS

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
```

---

## Risk register

| Risk                                                              | Mitigation                                                       |
| ----------------------------------------------------------------- | ---------------------------------------------------------------- |
| `@negrel/webpush` (or alternatives) doesn't run in Workers       | Task A5 includes a hand-rolled fallback path. Day-budget padded. |
| iOS Web Push silently fails for users on iOS < 16.4              | Detection short-circuits; UX shows a "Cập nhật iOS" tooltip.     |
| Service worker caches stale auth state                           | Workbox config explicitly excludes `/api/*` from any caching.    |
| Shared device leaks notifications to previous user               | `pushSubscriptions.endpoint` upsert overwrites `user_id` (last writer wins). |
| Push fan-out failure breaks Telegram path                        | Push is wrapped in try/catch in service; Telegram enqueue runs first; both go through `ctx.waitUntil`. |
| VAPID key compromised                                             | Rotation runbook in `docs/runbooks/vapid-key-rotation.md`.       |

---

## Completion definition

Implementation is complete when:
1. All tasks in Phases A–D are checked off and committed.
2. `pnpm test && pnpm typecheck && pnpm lint` pass cleanly.
3. The manual QA checklist passes on at least one Android device and one iOS device (16.4+).
4. A PR is open with the test plan filled in.
