# PWA Manual QA Checklist

Run this checklist before promoting any PWA or push-notification change. Items marked **(device required)** cannot be verified in a browser DevTools emulator — use a real phone.

## Pre-flight

- [ ] `pnpm --filter @crm/web build` succeeds
- [ ] `dist/sw.js`, `dist/manifest.webmanifest`, and `dist/registerSW.js` are present in the output
- [ ] `apps/api/.dev.vars` (local) and Workers secrets (prod) all contain `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT`
- [ ] `apps/web/.env` (local) and deploy env (prod) contain `VITE_VAPID_PUBLIC_KEY` matching the backend's public key

## Android (Chrome) — device required

- [ ] First open over HTTPS → after a few seconds, the install banner ("Cài app vào màn hình chính") appears
- [ ] Tap "Cài đặt" → app installs → opens from the home screen in standalone (no browser chrome)
- [ ] After ~10s in the app, the push permission prompt ("Bật thông báo đẩy?") appears
- [ ] Tap "Bật" → browser asks for permission → grant → no error toast
- [ ] In a separate session as an admin, hit `POST /api/v1/push/test` → notification arrives within seconds
- [ ] Close the app entirely (swipe away). Trigger a lead assignment via the web admin to your sale account → notification arrives even though the app is closed
- [ ] Tap the notification → app opens to the correct lead deep-link

## iOS Safari (16.4+) — device required

- [ ] First open in Safari → after ~10s, the iOS install hint modal appears with Share/Add-to-Home-Screen instructions
- [ ] Follow the instructions → app installs → opens from home screen in standalone (no Safari UI)
- [ ] After ~10s in the standalone app, the push permission prompt appears
- [ ] Tap "Bật" → iOS asks for permission → grant → no error toast
- [ ] Trigger a test push via `POST /api/v1/push/test` → notification arrives
- [ ] Lock the device. Trigger a lead assignment → notification appears on lock screen
- [ ] Tap the notification → app opens to the correct deep-link

## iOS < 16.4 (graceful degrade)

- [ ] Push permission prompt does **not** appear (push isn't supported on these versions)
- [ ] App still installs and works normally; user receives Telegram notifications as before

## Offline behavior

- [ ] Load the app over a real network so the SW can precache
- [ ] Enable airplane mode → reload the app → app shell loads, navigation between cached routes works
- [ ] Try to fetch fresh data (e.g., refresh leads list) → toast "Mất kết nối, vui lòng thử lại" appears
- [ ] Disable airplane mode → API calls work again

## Settings & lifecycle

- [ ] In Settings, the "Nhận thông báo đẩy" checkbox reflects current `users.push_enabled` state
- [ ] Toggle off → trigger an event → no push arrives (Telegram still does)
- [ ] Toggle back on → trigger an event → push arrives again
- [ ] Logout → `wrangler d1 execute crm_vfvh --local --command "SELECT COUNT(*) FROM push_subscriptions WHERE user_id = '<your-id>';"` returns 0 (subscription cleaned up)

## Update flow

- [ ] Build a new version (any code change is fine), deploy
- [ ] Open the installed app → after a few seconds, "Có bản mới của ứng dụng" toast appears
- [ ] Tap "Tải lại" → app reloads on the new version

## Deep-link auth fallback

- [ ] Logged out, open `/leads?id=<some-id>` directly → redirected to `/login?from=/leads?id=...`
- [ ] Log in → land on `/leads?id=<id>` (not `/`)

## Cleanup of dead subscriptions

- [ ] On a real device, install + subscribe → manually delete the row from `push_subscriptions` to simulate eviction
- [ ] Trigger an event → verify no error in Workers logs (404 from FCM/APNs is expected and self-prunes)
