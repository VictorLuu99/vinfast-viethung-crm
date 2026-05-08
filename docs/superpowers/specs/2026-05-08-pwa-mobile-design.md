# PWA Mobile App — Design Spec

**Date:** 2026-05-08
**Status:** Approved (pending implementation plan)
**Author:** Brainstormed via Claude Code

## Goal

Convert the existing CRM web app (`apps/web`) into an installable Progressive Web App (PWA) so the ~30–50 internal users at VinFast Việt Hùng can use it on iOS and Android phones like a native app, with offline app-shell access and push notifications for lead events.

## Non-Goals

- **Not** publishing to App Store or Google Play (no Apple/Google Developer accounts).
- **Not** building native iOS/Android apps with Capacitor or React Native.
- **Not** supporting offline writes (creating/editing leads while offline). API calls fail with a toast when offline; users retry when reconnected.
- **Not** redesigning the existing UI for mobile. The app is already responsive (Tailwind); only targeted mobile UX fixes (safe-area, install prompt) are in scope.
- **Not** adding a dedicated mobile bottom-nav bar.

## Constraints

- Cost: 0 VND. Everything must be free.
- Backend runs on Cloudflare Workers (Hono) — push sender library must work in Workers runtime.
- DB is D1 (SQLite). Schema changes via Drizzle migrations.
- All UI strings in Vietnamese.
- Existing notification system is **Telegram-only**: lead events (in `apps/api/src/modules/leads/events.ts` and similar) enqueue rows into `notification_log`, which the cron-driven dispatcher (`apps/api/src/modules/notifications/service.ts`) sends to Telegram. There is **no** in-app notification feed in the web app. Web Push is therefore a **new parallel channel**, triggered at the same event sites that currently enqueue Telegram messages — not a fan-out from existing in-app notifications.

## Architecture

### Service Worker & Caching

Use `vite-plugin-pwa` (Workbox under the hood) for service worker generation and manifest injection.

**Cache strategies:**

| Resource                    | Strategy             | Rationale                                                                |
| --------------------------- | -------------------- | ------------------------------------------------------------------------ |
| App shell (HTML, JS, CSS, fonts, icons) | `CacheFirst`         | Static between deployments; SW handles version invalidation.             |
| `/api/*` requests           | `NetworkOnly`        | Lead/customer data changes constantly; stale data is more dangerous than no data. |
| Images (avatars, logos)     | `StaleWhileRevalidate` | Show cached immediately, refresh in background.                          |

**Offline behavior:** The app loads its shell and lets the user navigate between cached routes. Any API call returns a network error → existing `apiFetch` error path shows a toast: "Mất kết nối, vui lòng thử lại."

**Update flow:** When a new SW version is detected, show a non-blocking toast: "Có bản mới, refresh để dùng" with a "Refresh" button that calls `skipWaiting` + reload.

### Web Push

**VAPID keys:** Generate one keypair (one-off script committed to `scripts/`).
- Private key + subject email: Cloudflare Workers secrets (`VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`), set via `wrangler secret put`.
- Public key: baked into the frontend at build time as `VITE_VAPID_PUBLIC_KEY` (read from `apps/web/.env` / CI env). The web app is a static Vite build; there is no runtime env-injection path.
- Document a manual rotation runbook in `docs/runbooks/` (out of scope for v1 implementation but the doc is in scope).

**New DB table** (`packages/db/src/schema.ts` → migration via `pnpm db:generate`):

```ts
push_subscriptions {
  id: text (ULID, PK)
  user_id: text (FK → users.id, indexed)
  endpoint: text (unique)
  p256dh_key: text
  auth_key: text
  user_agent: text (nullable)
  created_at: integer (ms epoch)
  last_used_at: integer (ms epoch)
}
```

One user may have multiple subscriptions (multiple devices).

**Endpoint dedup semantics (shared-device case):** `endpoint` is globally unique. On `POST /api/push/subscribe`, perform an upsert keyed on `endpoint`. If the existing row's `user_id` differs from the authenticated user (shared device, previous user logged out without cleanup), **overwrite** `user_id` and refresh keys — last writer wins. This prevents push notifications leaking to the previous user on a shared device.

**Per-user push toggle:** Add a `push_enabled` boolean column to the `users` table (default `true`). Surface in the existing user settings page as a single checkbox: "Nhận thông báo đẩy". The push fan-out skips users where `push_enabled = false`. (Note: there is no existing per-channel notification preferences table; this is the minimum viable preference.)

**New API module** `apps/api/src/modules/push/`:

- `POST /api/push/subscribe` — body: `{ endpoint, keys: { p256dh, auth }, userAgent }`. Upserts by endpoint, scoped to authenticated user. Returns `{ data: { id } }`.
- `DELETE /api/push/subscribe/:id` — removes a subscription (logout cleanup, device removed).
- `POST /api/push/test` — sends a test notification to the calling user's own subscriptions (debug only, role-gated to admins).

**Push sender** uses a Workers-compatible web-push library. The standard `web-push` npm package depends on Node crypto and **will not run in Workers** — confirmed. Candidates: `@negrel/webpush` or hand-rolled using Web Crypto API (VAPID JWT signing + AES-GCM payload encryption per RFC 8291). Implementation plan must run a spike to pick one and prove it works against FCM and APNs endpoints. **Risk:** if the spike reveals neither is viable in 1 day, escalate scope.

**Integration with existing event sites:** Identify every place that currently inserts into `notification_log` (today: `apps/api/src/modules/leads/events.ts` and any similar event emitters). At each site, after the existing Telegram-enqueue, also call a new `pushNotificationService.notifyUser(userId, { title, body, deepLinkUrl })`. The push call must be best-effort and non-blocking via `ctx.waitUntil()`. Push send failures must not affect the existing Telegram path.

**Channel filter:** Skip push fan-out if `users.push_enabled = false`. There is no per-event-type preference (out of scope).

**Service worker scope:** The SW must **not** intercept `/api/*` requests at all (configure Workbox to exclude this path). Caching API responses risks serving stale auth state or stale lead data.

### Frontend

**New Vite config:** Add `vite-plugin-pwa` with `registerType: 'prompt'` (manual update, not autoUpdate, to surface the "new version" toast). Configure manifest via plugin (replaces `public/site.webmanifest`).

**New components:**

- `<InstallPrompt />` — mounted in root layout. Detects platform, shows appropriate UI:
  - **Android**: capture `beforeinstallprompt`, show banner "Cài app vào màn hình chính" with install button.
  - **iOS Safari (not standalone)**: show modal with "Bấm Share → Add to Home Screen" + illustration.
  - **Standalone mode** (already installed) or **desktop**: render nothing.
  - Persists dismissal in `localStorage` to avoid re-prompting after user dismisses.

- `<PushPermissionPrompt />` — triggered on first visit to the Leads page (or after 10s idle on dashboard, whichever first). Shows modal "Bật thông báo để không bỏ lỡ lead mới?" → on accept, calls `Notification.requestPermission()` and subscribes via `POST /api/push/subscribe`. Persists state (`asked`/`granted`/`denied`) in `localStorage`.

- iOS detection helper that checks both iOS UA and standalone display mode.

**iOS Web Push constraints (must enforce in client code):**
1. Requires iOS 16.4+. Lower versions: hide the push prompt entirely, show a tooltip "Cập nhật iOS lên 16.4 trở lên để nhận thông báo".
2. The PWA must be in **standalone display mode** when subscribing — `pushManager.subscribe()` from a Safari tab silently fails. Detection: `window.matchMedia('(display-mode: standalone)').matches`.
3. `pushManager.subscribe()` MUST pass `userVisibleOnly: true` (Apple rejects silent push).
4. iOS may evict push subscriptions if the PWA hasn't been opened in ~weeks. Backend pruning of 404/410 endpoints handles this; user can re-subscribe by reopening the app.

**Mobile UX fixes (targeted, not a redesign):**

- `index.html` viewport: add `viewport-fit=cover` for iPhone notch.
- Root layout CSS: apply `env(safe-area-inset-top/bottom/left/right)` to header and any fixed footer.
- `theme-color` meta in manifest matching app header color.
- Disable pull-to-refresh on infinite-scroll pages via `overscroll-behavior: contain`.

**Logout cleanup:** On successful subscribe, the API returns the row `id`; the frontend persists it in `localStorage` (`pushSubscriptionId`). On logout, before clearing the session, call `DELETE /api/push/subscribe/:id` using that stored id, then clear the localStorage key. Best-effort — don't block logout if it fails. Also call `subscription.unsubscribe()` browser-side to revoke the local PushSubscription.

**Notification deep-link auth fallback:** When a user taps a notification, the SW opens the app at the deep-link URL. The browser sends existing cookies, but if the JWT cookie has expired, the API gates will redirect to login. Document this as expected behavior: user lands on login → enters password → the existing post-login redirect logic carries them to the originally-requested deep link. No new auth code required, but verify the post-login redirect honors the deep-link path.

## Components & Responsibilities

| Layer    | Component                                            | Responsibility                                                            |
| -------- | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| Build    | `vite-plugin-pwa` config in `apps/web/vite.config.ts` | Generate SW, inject manifest, configure cache strategies.                 |
| DB       | `push_subscriptions` table + Drizzle schema          | Persist per-device push subscriptions.                                    |
| API      | `apps/api/src/modules/push/{routes,repo,service}.ts` | Subscribe/unsubscribe/test endpoints.                                     |
| API      | Hooks at every existing `notification_log` insertion site (e.g., `apps/api/src/modules/leads/events.ts`) | Call `pushNotificationService.notifyUser` alongside Telegram enqueue. |
| API      | New `apps/api/src/modules/push/service.ts` `notifyUser` helper | Look up subscriptions, check `users.push_enabled`, fan-out via `ctx.waitUntil()`. |
| DB       | `users.push_enabled` boolean column (migration)        | Per-user kill switch for push notifications.                              |
| API      | Push sender utility (Workers-compatible web-push)    | Sign and POST to push endpoints; prune dead subscriptions.                |
| Frontend | `<InstallPrompt />`                                  | Platform-aware install UX.                                                |
| Frontend | `<PushPermissionPrompt />`                           | Request permission with smart timing; subscribe via API.                  |
| Frontend | `<UpdateAvailableToast />`                           | Surface new SW version to user, trigger refresh.                          |
| Frontend | Service worker (generated) + manifest                | Offline shell, push event handler, notification click → deep link.        |
| Frontend | iOS detection + safe-area CSS                        | Notch/home-indicator handling, iOS PWA install guide.                     |

## Data Flow

### Install flow (Android)
1. User visits site → browser fires `beforeinstallprompt`.
2. `<InstallPrompt />` captures event, shows banner.
3. User taps "Cài" → `event.prompt()` → browser handles install.
4. App reopens from home screen in standalone mode.

### Install flow (iOS)
1. User visits site on Safari → no `beforeinstallprompt` available.
2. Detect iOS + non-standalone → show modal with Share → Add to Home Screen instructions.
3. User follows instructions manually.
4. App reopens from home screen in standalone mode.

### Push subscription
1. User on Leads page → `<PushPermissionPrompt />` shows.
2. User accepts → `Notification.requestPermission()` → granted.
3. Frontend gets `PushSubscription` from `registration.pushManager.subscribe({ applicationServerKey: VAPID_PUBLIC })`.
4. POST `/api/push/subscribe` with endpoint + keys + userAgent.
5. Backend upserts into `push_subscriptions`.

### Push delivery
1. Server-side event happens (e.g., new lead assigned to user X).
2. Existing event handler enqueues Telegram notification into `notification_log` as today.
3. Same handler also calls `pushNotificationService.notifyUser(X, ...)` — wrapped in `ctx.waitUntil()` so it doesn't block the API response.
4. Helper checks `users.push_enabled`; skips if false.
5. Helper queries `push_subscriptions WHERE user_id = X`.
6. For each subscription, sign with VAPID + POST to endpoint.
7. On 404/410 response: delete the subscription row (device unregistered).
8. SW on device receives `push` event → shows notification with title, body, icon, deep-link URL.
9. User taps notification → SW `notificationclick` → opens app at the deep-link (auth fallback to login if JWT expired).

## Error Handling

| Failure                                | Behavior                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------- |
| API call fails offline                 | Existing `apiFetch` error path → toast "Mất kết nối, vui lòng thử lại".   |
| Push subscribe fails (server error)    | Toast "Không thể bật thông báo, thử lại sau". Don't persist `granted` state. |
| Push subscribe fails (permission denied) | Persist `denied` in localStorage. Don't ask again unless user clicks a "Bật thông báo" button in settings (future). |
| Push send returns 404/410              | Delete subscription row. Log for observability.                           |
| Push send returns 5xx                  | Log, don't retry (best-effort). User still receives the Telegram notification via the existing channel. |
| SW registration fails                  | Log to console. App still works as a normal SPA without offline/push.     |
| iOS user on Safari (not standalone) tries to enable push | Detection short-circuits before `requestPermission`. Show iOS install guide instead. |

## Testing Strategy

| Layer    | Tool                  | Coverage                                                                  |
| -------- | --------------------- | ------------------------------------------------------------------------- |
| Unit (web) | Vitest              | Platform detection, install state machine, subscription helpers.          |
| Unit (api) | Miniflare + D1      | `/api/push/subscribe` endpoints, repo, service. Mock the push sender; do **not** mock D1. |
| Integration (api) | Miniflare + D1 | Full flow: notification creation → push fan-out called with right args.   |
| E2E      | Playwright (skip)     | Playwright cannot reliably test install banners or real push delivery; documented as out-of-scope. |
| Manual QA | Real devices        | Mandatory before each rollout stage. Checklist below.                     |

**Manual QA checklist** (committed as `docs/manual-qa-pwa.md`):

- [ ] Android Chrome: install banner appears → install → app launches standalone from home screen
- [ ] Android: enable push → trigger test → notification appears (app foreground)
- [ ] Android: enable push → close app → trigger event → notification appears
- [ ] iOS Safari ≥ 16.4: iOS install guide modal appears → user can follow it → app installs to home screen
- [ ] iOS PWA standalone: enable push → trigger event → notification appears
- [ ] Offline: enable airplane mode → reload → app shell loads, navigation between cached routes works
- [ ] Offline: try to load fresh data → toast "Mất kết nối" appears
- [ ] Logout: subscription is deleted from DB
- [ ] New deploy: SW update detected → "Có bản mới" toast appears → refresh loads new version
- [ ] Notification tap deep-links to correct lead

## Rollout Plan

**Stage 1 — Soft launch (2–3 days):** Deploy to prod silently. Author + 2–3 sale users install on real devices, use daily, report bugs.

**Stage 2 — Team-wide (1 week):** Send Telegram message with install instructions (per-platform). Monitor `push_subscriptions.last_used_at` to track active devices.

**Stage 3 — Optimize:** Address any iOS install friction with FAQ. Debug push delivery failures from logs.

## Effort Estimate

| Task                                                                       | Days   |
| -------------------------------------------------------------------------- | ------ |
| Setup `vite-plugin-pwa`, manifest, offline cache config                    | 0.5    |
| `push_subscriptions` table, migration, repo, 3 API endpoints               | 0.5    |
| Workers-compatible web-push spike + integration at event sites             | 1.5 (was 1.0 — risk-padded for library uncertainty) |
| `users.push_enabled` migration + settings UI checkbox                      | 0.25   |
| Frontend: `<InstallPrompt />`, `<PushPermissionPrompt />`, subscribe flow  | 1.0    |
| iOS-specific UX (install guide modal, safe-area CSS)                       | 0.5    |
| Update toast component, manual QA, bug fixes                               | 0.5    |
| **Total**                                                                  | **~4.75** (round to 5) |

## Open Questions for Implementation Plan

1. **Workers-compatible web-push library:** Spike needed (1 day budget, padded). `web-push` (npm) uses Node crypto and is confirmed incompatible with Workers. Candidates: `@negrel/webpush`, manual implementation via Web Crypto API (VAPID JWT + AES-GCM RFC 8291). Pick during planning. Risk: if neither viable in budget, escalate.
2. **VAPID key rotation runbook:** Document manual rotation steps in `docs/runbooks/`. Rotation itself is not implemented in v1 (would require key versioning).
3. **Deep-link routing for notification taps:** Verify TanStack Router can handle initial-load navigation from a SW `clients.openWindow(url)` call. Should work since it's a standard URL load, but confirm in spike.
4. **Post-login redirect honors deep links:** Confirm the existing login flow preserves the originally-requested path through the auth redirect (used for the JWT-expired notification-tap fallback).
