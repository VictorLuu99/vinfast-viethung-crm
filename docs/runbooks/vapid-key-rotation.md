# VAPID Key Rotation Runbook

## When to rotate

- Suspected key compromise
- Annual security hygiene
- Vendor/team handover

## Impact

**All existing push subscriptions become invalid the moment you rotate.** Every user must re-subscribe by reopening the PWA on their device. Plan rotations during low-activity periods and announce via Telegram beforehand.

## Steps

1. **Generate a new keypair** (does not affect anything yet — it's just output to your terminal):

   ```bash
   node scripts/generate-vapid-keys.mjs
   ```

   Capture the three values: `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, and decide on a `VAPID_SUBJECT` (e.g., `mailto:admin@vinfastviethung.com`).

2. **Update Workers secrets (production)**:

   ```bash
   cd apps/api
   wrangler secret put VAPID_PUBLIC_KEY
   wrangler secret put VAPID_PRIVATE_KEY
   wrangler secret put VAPID_SUBJECT
   ```

3. **Update frontend env** — set `VITE_VAPID_PUBLIC_KEY` in the deploy environment for `apps/web` and trigger a redeploy. The web app must be rebuilt because the public key is baked at build time.

4. **Truncate the subscriptions table** to force every device to re-subscribe with the new key:

   ```bash
   wrangler d1 execute crm_vfvh --remote --command "DELETE FROM push_subscriptions;"
   ```

5. **Announce on Telegram** — ask users to reopen the app and re-enable notifications when prompted.

## Verification

- After rotation, log in on a test device, accept the push permission prompt, then trigger a test notification via `POST /api/v1/push/test` (admin role required). The notification should arrive.
- Check `wrangler tail` for any 401/403 responses from FCM/APNs endpoints — these would indicate the new VAPID JWT is malformed.

## Rollback

If something is broken, revert the Workers secrets to the previous values (`wrangler secret put` again with the old values you should have saved before rotating), redeploy the frontend with the old `VITE_VAPID_PUBLIC_KEY`, and ask users to re-subscribe again. Subscriptions made under the new key will be invalid against the old key — they need another reset.
