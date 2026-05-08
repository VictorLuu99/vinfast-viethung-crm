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
- Existing notification module (`apps/api/src/modules/notifications`) is the integration point; do not duplicate event detection logic.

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

**VAPID keys:** Generate one keypair, store private key as Cloudflare Workers secret (`VAPID_PRIVATE_KEY`), expose public key to frontend via existing env mechanism.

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

One user may have multiple subscriptions (multiple devices). Endpoint is unique to dedupe re-subscriptions from the same device.

**New API module** `apps/api/src/modules/push/`:

- `POST /api/push/subscribe` — body: `{ endpoint, keys: { p256dh, auth }, userAgent }`. Upserts by endpoint, scoped to authenticated user. Returns `{ data: { id } }`.
- `DELETE /api/push/subscribe/:id` — removes a subscription (logout cleanup, device removed).
- `POST /api/push/test` — sends a test notification to the calling user's own subscriptions (debug only, role-gated to admins).

**Push sender** uses a Workers-compatible web-push library. Candidates: `@negrel/webpush` or hand-rolled using Web Crypto API (the standard `web-push` npm package depends on Node crypto and won't run in Workers — verify before committing). Implementation plan must validate library choice in a spike.

**Integration into existing notifications module:** In the existing notification creation path (`apps/api/src/modules/notifications`), after persisting an in-app notification, fan out to push: query `push_subscriptions` by `user_id`, send to each endpoint best-effort (catch errors, prune 410 Gone subscriptions). Push send is fire-and-forget — must not block the API response. Use `ctx.waitUntil()` to keep the Worker alive.

**Channel preference:** Respect existing per-user notification preferences. If a user has disabled push (or all notifications), skip the fan-out.

### Frontend

**New Vite config:** Add `vite-plugin-pwa` with `registerType: 'prompt'` (manual update, not autoUpdate, to surface the "new version" toast). Configure manifest via plugin (replaces `public/site.webmanifest`).

**New components:**

- `<InstallPrompt />` — mounted in root layout. Detects platform, shows appropriate UI:
  - **Android**: capture `beforeinstallprompt`, show banner "Cài app vào màn hình chính" with install button.
  - **iOS Safari (not standalone)**: show modal with "Bấm Share → Add to Home Screen" + illustration.
  - **Standalone mode** (already installed) or **desktop**: render nothing.
  - Persists dismissal in `localStorage` to avoid re-prompting after user dismisses.

- `<PushPermissionPrompt />` — triggered on first visit to the Leads page (or after 10s idle on dashboard, whichever first). Shows modal "Bật thông báo để không bỏ lỡ lead mới?" → on accept, calls `Notification.requestPermission()` and subscribes via `POST /api/push/subscribe`. Persists state (`asked`/`granted`/`denied`) in `localStorage`.

- iOS detection helper that checks both iOS UA and standalone display mode (push only works in standalone iOS PWAs ≥ 16.4).

**Mobile UX fixes (targeted, not a redesign):**

- `index.html` viewport: add `viewport-fit=cover` for iPhone notch.
- Root layout CSS: apply `env(safe-area-inset-top/bottom/left/right)` to header and any fixed footer.
- `theme-color` meta in manifest matching app header color.
- Disable pull-to-refresh on infinite-scroll pages via `overscroll-behavior: contain`.

**Logout cleanup:** On logout, fetch the current subscription endpoint and call `DELETE /api/push/subscribe/:id` before clearing the session. Best-effort — don't block logout if it fails.

## Components & Responsibilities

| Layer    | Component                                            | Responsibility                                                            |
| -------- | ---------------------------------------------------- | ------------------------------------------------------------------------- |
| Build    | `vite-plugin-pwa` config in `apps/web/vite.config.ts` | Generate SW, inject manifest, configure cache strategies.                 |
| DB       | `push_subscriptions` table + Drizzle schema          | Persist per-device push subscriptions.                                    |
| API      | `apps/api/src/modules/push/{routes,repo,service}.ts` | Subscribe/unsubscribe/test endpoints.                                     |
| API      | Hook in `apps/api/src/modules/notifications/service.ts` | Fan-out web push alongside in-app notification creation.                  |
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
1. Server-side event creates a notification (e.g., new lead assigned).
2. Existing notifications service persists in-app notification.
3. Fan-out hook queries `push_subscriptions WHERE user_id = ?`.
4. For each subscription, sign with VAPID + POST to endpoint via `ctx.waitUntil()`.
5. On 404/410 response: delete the subscription row (device unregistered).
6. SW on device receives `push` event → shows notification with title, body, icon, deep-link URL.
7. User taps notification → SW `notificationclick` → opens app at the deep-link.

## Error Handling

| Failure                                | Behavior                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------- |
| API call fails offline                 | Existing `apiFetch` error path → toast "Mất kết nối, vui lòng thử lại".   |
| Push subscribe fails (server error)    | Toast "Không thể bật thông báo, thử lại sau". Don't persist `granted` state. |
| Push subscribe fails (permission denied) | Persist `denied` in localStorage. Don't ask again unless user clicks a "Bật thông báo" button in settings (future). |
| Push send returns 404/410              | Delete subscription row. Log for observability.                           |
| Push send returns 5xx                  | Log, don't retry (best-effort). User still sees in-app notification.      |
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
| Workers-compatible web-push spike + integration into notifications module  | 1.0    |
| Frontend: `<InstallPrompt />`, `<PushPermissionPrompt />`, subscribe flow  | 1.0    |
| iOS-specific UX (install guide modal, safe-area CSS)                       | 0.5    |
| Update toast component, manual QA, bug fixes                               | 0.5    |
| **Total**                                                                  | **~4** |

## Open Questions for Implementation Plan

1. **Workers-compatible web-push library:** Spike needed. `web-push` (npm) uses Node crypto. Candidates: `@negrel/webpush`, manual implementation via Web Crypto API. Pick during planning.
2. **Notification preferences UI:** Today users may not have a per-channel toggle for push. Plan must check existing `notifications` module schema and either reuse or add a `push_enabled` toggle in user settings.
3. **VAPID key rotation:** Out of scope for v1, but document a manual rotation runbook.
4. **Deep-link routing for notification taps:** Need to confirm TanStack Router can handle initial-load navigation from a SW-provided URL.
