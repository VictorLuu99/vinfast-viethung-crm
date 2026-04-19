# Telegram Bot — Manual QA Checklist

Run this after deploying the API + running `pnpm --filter @crm/api telegram:setup`. Every unchecked box below represents a manual verification step that automated tests don't cover (UI interaction, real Telegram rendering, group vs DM behavior).

Environment prerequisites:
- Migration `0003` (telegram_sessions + unique index) applied to prod D1
- Migration `0004` (notification_log.reply_markup) applied to prod D1
- `TELEGRAM_WEBHOOK_SECRET` set via `wrangler secret put`
- Webhook registered via `telegram:setup` script
- Test user accounts created: 1 sale, 1 marketing, 1 admin, all with bound Telegram Chat IDs

## Pre-flight

- [ ] `/start` in bot → replies with chatId
- [ ] Telegram command menu shows: /menu, /mylead, /newlead, /report, /cancel, /help
- [ ] Unknown chatId (not in CRM) gets "chưa được liên kết" message
- [ ] Inactive user's chatId gets "đã bị vô hiệu hóa" message

## Sale flow (as sale user)

### Lead notifications
- [ ] Admin creates/assigns a lead → sale receives DM with 4 buttons ([Tiếp nhận] [Đánh dấu Nóng] [Thêm ghi chú] [Xem chi tiết])
- [ ] Branch group (if configured) also receives short text: "🔔 Lead mới: ..." without buttons

### /menu + /mylead
- [ ] `/menu` shows 4 buttons: Lead của tôi, Tra khách, Báo cáo tôi, Xếp hạng
- [ ] `/mylead` opens tab view with "Cần làm / Đang xử lý / Đã chốt" tabs
- [ ] Each tab shows correct leads (uncontacted → Cần làm; 8 middle statuses → Đang xử lý; purchased/lost → Đã chốt)
- [ ] Pagination works (6+ leads → ⬅ Trước / Sau ➡ buttons appear)
- [ ] Priority sort: hot leads appear first

### Lead detail & actions
- [ ] Tap a lead row → shows detail message with Vietnamese status label
- [ ] Detail shows: name, phone, area, vehicles, priority, status, sale note, "Update cuối: Xh trước"
- [ ] Status transition buttons (7 options: Không bắt máy, Đang cân nhắc, Đã ghé showroom, Đang chốt, Trả góp, Đặt cọc, Chờ xe)
- [ ] Current status button is hidden
- [ ] Tap status → lead updates, detail view refreshes
- [ ] Tap priority → priority updates
- [ ] Tap "Tiếp nhận" (only for uncontacted leads assigned to self) → status becomes "new"

### Add note
- [ ] Tap "Thêm ghi chú" → bot prompts for text
- [ ] Type message → note saved on lead, detail view refreshes
- [ ] `/cancel` during prompt clears session

### Edit info (3 steps)
- [ ] Tap "Sửa thông tin" → prompts for name
- [ ] Skip name → prompts for area
- [ ] Type area or skip → prompts for vehicle multi-select
- [ ] Toggle vehicles → ✓ marker appears
- [ ] Tap "Xong" → lead info updated
- [ ] Skip all → no DB change (no-op patch)

### Mark lost
- [ ] Tap "Mất lead" → confirmation prompt
- [ ] Tap "Xác nhận mất" → prompts for optional reason
- [ ] Type reason → lead status = lost, saleNote = reason
- [ ] Or tap "Bỏ qua" → lead status = lost, no reason
- [ ] Tap "Hủy" on confirm → no change

### Close purchase (6 steps)
- [ ] Tap "Chốt xe" → vehicle list
- [ ] Select vehicle → color picker
- [ ] Select color or "Bỏ qua" → price prompt
- [ ] Type "42tr" or "42000000" → payment prompt (validates: rejects too low/high)
- [ ] Select payment method → invoice prompt
- [ ] Type invoice or "Bỏ qua" → confirm summary
- [ ] Tap "Xác nhận" → lead status = purchased, DM received with monthly total
- [ ] Branch group receives celebration message
- [ ] CEO group receives celebration message (if configured)
- [ ] Tap "Hủy" at any step → session cleared

### Customer search
- [ ] Tap "Tra khách" → prompts for phone
- [ ] Type valid phone (matching existing customer) → shows summary + "Xem lead hiện tại" button (if active lead)
- [ ] Type phone not in DB → shows "Không tìm thấy" + Menu button (for sale role)
- [ ] Type invalid phone (abc/too short) → error hint, session stays
- [ ] Tap "Hủy" → session cleared

### Reports
- [ ] `/report` or "Báo cáo tôi" button → personal monthly report
- [ ] Report shows: lead tiếp nhận, đã chốt, close rate, lead nóng, lead 24h
- [ ] "Tháng trước" button → prior month's report
- [ ] "Xếp hạng" button → leaderboard with medals 🥇🥈🥉
- [ ] Current user's row has "🎯 bạn" marker

### Stale/hot alerts
- [ ] Wait for 15-min cron tick → old lead triggers stale/hot DM with "Xem lead" button
- [ ] Tap button → opens detail view
- [ ] Branch group (if configured) gets short text, no buttons

## Marketing flow (as marketing user)

- [ ] `/menu` shows 2 buttons: Tạo lead mới, Tra khách
- [ ] `/newlead` or "Tạo lead mới" → prompts phone
- [ ] Type phone not in DB → prompts name → area → source (buttons) → priority → vehicles (multi-select) → assign sale (filtered by branch) → confirm
- [ ] Tap "Tạo" → lead created, sale receives DM, confirmation shown
- [ ] Type phone of existing customer → warning with "Xem khách cũ / Tiếp tục tạo" buttons
- [ ] Tap "Tiếp tục tạo" → flow continues, creates lead merged into existing customerId
- [ ] Invalid phone format → error hint, session stays
- [ ] Sale role tries `/newlead` → "Bạn không có quyền" message

## Admin / super_admin flow

- [ ] `/menu` shows only "Mở CRM" URL button (no action buttons)
- [ ] Tapping URL opens the web app
- [ ] Hot-3d escalation → admin DM with "Xem trong app" URL button
- [ ] Admin cannot execute lead actions through bot (verify by sending known callback data — should see fallback message)

## Web app onboarding

- [ ] Users list shows "⚠ Chưa có Telegram" badge for sale/marketing without chatId
- [ ] Create user form requires Telegram Chat ID for sale/marketing (save disabled until valid)
- [ ] Help text visible explaining how to get chatId
- [ ] Sale/marketing user with no chatId sees banner "Chưa kết nối Telegram" on dashboard
- [ ] Banner dismissible (X button works)

## Edge cases

- [ ] `/cancel` during any flow clears session, bot acknowledges
- [ ] Session expires after 30 min inactivity → next text gets "Mình không hiểu" fallback
- [ ] Stale callback (e.g., tap "Tiếp nhận" on already-accepted lead) → friendly error message
- [ ] User spam same button rapidly → idempotent (no duplicate state changes)
- [ ] Telegram sends duplicate `update_id` → deduped (see logs for "duplicate" skip)

## Logging

- [ ] Cloudflare Workers logs show no unexpected errors for 24h period
- [ ] `[bot ...]` prefixed log lines appear for invocations
- [ ] Dispatch cron logs include `sessionsCleaned` count

## Rollback procedure

If anything breaks in production:

1. Unset webhook to halt bot: `curl "https://api.telegram.org/bot<TOKEN>/deleteWebhook"`
2. Existing notification flow (text-only DM/group) continues via cron dispatcher
3. Users manually use web app for any actions that would normally be bot-driven
4. Diagnose + deploy fix + re-run `telegram:setup`

## Sign-off

- [ ] All sale checks pass
- [ ] All marketing checks pass
- [ ] All admin checks pass
- [ ] Web onboarding checks pass
- [ ] Edge cases verified
- [ ] Logs clean for 24h
- [ ] Team notified bot is live
