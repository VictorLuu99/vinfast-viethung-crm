# Telegram Comprehensive Bot (Bot Telegram toàn diện cho Sale & Marketing)

## Summary

Mở rộng bot Telegram hiện tại (chỉ gửi notification 1-chiều) thành một giao diện tương tác đầy đủ, cho phép **Sale** thực hiện mọi thao tác nghiệp vụ hàng ngày (nhận lead, cập nhật status, ghi chú, chốt xe, xem báo cáo) và **Marketing** tạo lead mới — tất cả qua Telegram mà không cần mở website. Bot dùng inline keyboard làm UX chủ đạo, command shortcuts làm phụ trợ, và conversation state machine cho các flow đa-bước. Admin/super_admin vẫn dùng website cho các tác vụ quản trị.

## Current State

- `packages/telegram` chỉ có `sendTelegramMessage` + templates (1-chiều: noti).
- `apps/api/src/modules/telegram/webhook.ts` đã xử lý `/start` và `/id` để user lấy chatID.
- `users.telegramChatId` đã có trong schema (nullable, không unique).
- `branches.telegramGroupId` + `telegramTopicId` đã dùng cho group notifications.
- `notification_log` đã có pipeline dispatcher (cron 5 phút).
- Lead pipeline status: `uncontacted → new → contacted → test_drive → negotiation → deposited → purchased/lost`.
- 4 roles: `super_admin`, `admin`, `marketing`, `sale`.
- Services đã đầy đủ cho toàn bộ lead operations (`acceptLeadService`, `changeStatusService`, `createLeadService`, `closePurchaseService`, v.v.) — bot sẽ reuse, không duplicate business logic.

## Design

### 1. Scope & Users

| Role | Dùng bot? | Các thao tác trong scope |
|---|---|---|
| **sale** | ✅ Toàn bộ thao tác hàng ngày | Xem lead (`/mylead`), accept, change status, change priority, add sale note, close purchase, edit lead info, search customer theo phone, xem báo cáo cá nhân + leaderboard branch |
| **marketing** | ✅ Giới hạn | Tạo lead mới (single), search customer theo phone |
| **admin** | ❌ Chỉ nhận noti | Nhận alert escalation; thao tác vẫn ở website |
| **super_admin** | ❌ Chỉ nhận noti | Tương tự admin |

**Out of scope (xem mục §11):** bulk import, admin thao tác qua bot, re-assign lead, rich media, đa ngôn ngữ, opt-out noti.

### 2. Kiến trúc tổng thể

**Module layout mới:**

```
apps/api/src/modules/telegram/
├── webhook.ts              # Cloudflare endpoint nhận update từ Telegram (giữ + mở rộng)
├── router.ts               # Dispatch command & callback_query; encode/parse callback_data
├── session.ts              # CRUD telegram_sessions
├── keyboards.ts            # Builders cho inline keyboards
├── auth.ts                 # reverse-lookup chatId → user; build AuthedUser giả
├── handlers/
│   ├── start.ts            # /start — trả chatId (giữ nguyên)
│   ├── menu.ts             # /menu — main menu theo role
│   ├── myLeads.ts          # /mylead — list lead của sale theo tab
│   ├── leadDetail.ts       # Show detail + action buttons
│   ├── leadActions.ts      # Accept, status, priority, note, close purchase
│   ├── newLead.ts          # MKT multi-step create-lead
│   ├── customerSearch.ts   # Search theo phone
│   └── reports.ts          # Báo cáo cá nhân + leaderboard branch
└── __tests__/              # Miniflare integration tests

packages/telegram/src/
├── client.ts               # Mở rộng: sendMessage hỗ trợ inline_keyboard
└── templates.ts            # Mở rộng: templates với buttons
```

**Flow lifecycle một message:**

1. `POST /api/telegram/webhook` → webhook.ts parse update, validate `X-Telegram-Bot-Api-Secret-Token`.
2. `auth.ts` reverse-lookup chatId → user. Reject nếu không tìm thấy / inactive (reply hướng dẫn).
3. `router.ts` dispatch:
   - `callback_query` → parse `callback_data` → handler tương ứng.
   - Text `/command` → command handler.
   - Text thường → check active session → nếu có, đưa vào state machine; nếu không, reply `/menu` hint.
4. Handler gọi existing service (`leadsService`, `customersService`, ...) với `AuthedUser` từ `auth.ts`.
5. Handler reply bằng `sendMessage` + inline_keyboard mới.
6. Return `200 OK` (luôn 200 để Telegram không retry).

**Nguyên tắc cốt lõi:**

1. **Không duplicate business logic.** Mọi mutation đi qua service layer hiện có.
2. `auth.ts` build `AuthedUser` y như JWT middleware để service chạy nguyên vẹn (role checks, branch scoping).
3. Mọi outbound message qua `packages/telegram` client.

### 3. Database

#### 3.1 Bảng mới: `telegram_sessions`

```ts
export const telegramSessions = sqliteTable(
  'telegram_sessions',
  {
    chatId: text('chat_id').primaryKey(),
    userId: text('user_id').notNull().references(() => users.id),
    stateKey: text('state_key').notNull(),
    stateData: text('state_data').notNull(),      // JSON { step, inputs, ... }
    expiresAt: integer('expires_at').notNull(),   // ms-epoch, default = now + 30 phút
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxExpires: index('idx_tg_sessions_expires').on(t.expiresAt),
  }),
);
```

- **1 session active / chatId** — bắt đầu flow mới ⇒ UPSERT đè session cũ.
- TTL 30 phút. Mỗi write reset `expiresAt`.
- Cleanup: piggy-back vào cron 5 phút hiện tại (notification dispatcher) — batch delete rows có `expiresAt < now`.
- **Dependency direction:** `scheduled.ts` (chứa cron) import cleanup function từ `modules/telegram/session.ts`. Không để `session.ts` import ngược lại scheduled — tránh circular.

`stateKey` patterns:
- `create_lead` — MKT tạo lead
- `add_note:<leadId>` — sale đang gõ note cho lead cụ thể
- `close_purchase:<leadId>` — sale đang trong flow chốt xe
- `lost_reason:<leadId>` — sale nhập lý do mất
- `edit_info:<leadId>` — sale sửa info lead
- `customer_search` — chờ nhập phone

`stateData` mẫu:
```json
{ "step": 3, "inputs": { "phone": "0912...", "fullName": "...", "area": "Cầu Giấy" } }
```

#### 3.2 Sửa `users` — unique index cho `telegramChatId`

```ts
// Partial unique index, SQLite supports WHERE clause
uniqTgChat: uniqueIndex('uniq_users_telegram_chat_id')
  .on(t.telegramChatId)
  .where(sql`${t.telegramChatId} IS NOT NULL`),
```

Lý do: reverse-lookup chatId → user phải 1-1.

#### 3.3 Validation (không đổi DB)

Giữ `telegramChatId` nullable ở DB. Validate **bắt buộc** khi `role ∈ {sale, marketing}` ở:

- `@crm/shared` Zod schemas (`createUserInputSchema`, `updateUserInputSchema`) — dùng `.refine()`.
- Form web `/users` — disable save khi empty, show error message.

Backward compat: user sale/marketing cũ thiếu chatID vẫn login web được; hiện warning badge ở `/users` và banner ở trang chủ.

#### 3.4 Callback data encoding

Telegram giới hạn `callback_data` ≤ 64 bytes. Format `<action>:<arg>:<arg>`:

| Pattern | Ví dụ | Ý nghĩa |
|---|---|---|
| `l.acc:<leadId>` | `l.acc:01HXYZ...` | Accept lead |
| `l.st:<leadId>:<status>` | `l.st:01HX..:contacted` | Change status |
| `l.pr:<leadId>:<priority>` | `l.pr:01HX..:hot` | Change priority |
| `l.note:<leadId>` | `l.note:01HX..` | Prompt input note |
| `l.close:<leadId>` | `l.close:01HX..` | Start close flow |
| `l.lost:<leadId>` | `l.lost:01HX..` | Mark lost (→ confirm + reason) |
| `l.det:<leadId>` | `l.det:01HX..` | Detail lead |
| `l.edit:<leadId>` | `l.edit:01HX..` | Start edit info flow |
| `ml.tab:<tab>:<page>` | `ml.tab:active:2` | My leads: tab + page |
| `nl.src:<sourceId>` | `nl.src:01HS..` | New-lead: chọn source |
| `nl.veh:<modelId>` | `nl.veh:01HV..` | New-lead: toggle vehicle |
| `nl.sale:<saleId>` | `nl.sale:01HU..` | New-lead: chọn sale |
| `nl.prio:<p>` | `nl.prio:hot` | New-lead: priority |
| `nl.done` / `nl.cancel` |  | New-lead submit/cancel |
| `cp.veh:<modelId>` |  | Close-purchase: chọn xe |
| `cp.color:<c>` |  | Close-purchase: màu |
| `cp.pay:<m>` |  | Close-purchase: payment |
| `cp.confirm` / `cp.cancel` |  | Close-purchase submit/cancel |
| `rp.me` / `rp.board` |  | Báo cáo cá nhân / leaderboard |
| `menu` |  | Back to main menu |

ULID = 26 chars → tổng callback_data luôn < 64 bytes. Helpers `encodeCallback()` / `parseCallback()` trong `router.ts`.

### 4. Auth & Onboarding chatID

#### 4.1 Mô hình auth

**Trust chatID hoàn toàn.** Admin thu thập chatID của nhân viên (họ `/start` bot → bot reply chatID → gửi admin) rồi nhập tay vào form tạo user. Mọi message từ chatID đó = user đó. Không OTP, không password prompt trong bot.

Lý do: scale nhỏ (30-50 user), thiết bị của nhân viên thường unlock-ready, UX priority cao hơn risk.

#### 4.2 Form Create/Edit User (web)

- `telegramChatId` **required khi role ∈ {sale, marketing}**, optional khi role ∈ {admin, super_admin}.
- Label: `Telegram Chat ID *` + inline instruction:
  > ℹ️ Cách lấy Chat ID:
  > 1. Nhân viên mở Telegram, tìm bot hoặc link `t.me/[tên bot]`
  > 2. Bấm "Start" (hoặc gõ `/start`)
  > 3. Bot reply số Chat ID — copy và dán vào ô này
- Validation:
  - Required theo role.
  - Format: chỉ chữ số (`^\d{6,15}$`).
  - Uniqueness: check trước khi save; error tiếng Việt nếu trùng.

#### 4.3 Backfill users cũ

Migration **không** ép user cũ phải có chatID. Thay vào đó:
- Trang `/users` (admin) hiện badge `⚠ Chưa có Telegram` cho user sale/marketing thiếu chatID.
- User sale/marketing login web mà thiếu chatID → hiện banner nhắc liên hệ admin.

#### 4.4 `auth.ts` API

```ts
// apps/api/src/modules/telegram/auth.ts
export async function resolveTelegramUser(
  db: AppDb,
  chatId: string,
): Promise<AuthedUser | null>;
```

- Reverse-lookup qua `usersRepo.getByTelegramChatId(chatId)` (repo method **mới**).
- Return `null` nếu không tìm thấy / user `active=false`.
- Nếu tìm thấy → build `AuthedUser = { id, role, branchId, displayName, username }`.

### 5. Command list & Main Menu

#### 5.1 Commands

| Command | Role | Mục đích |
|---|---|---|
| `/start` | Public | Reply chatId (đã có) |
| `/id`, `/chatid` | Public | Reply chatId (đã có) |
| `/menu` | Sale, MKT | Main menu |
| `/mylead` | Sale | Shortcut "Lead của tôi" |
| `/newlead` | MKT | Start flow tạo lead |
| `/report` | Sale | Shortcut báo cáo |
| `/cancel` | Sale, MKT | Clear session, hủy flow |
| `/help` | Public | List command theo role |

Unknown command / text không thuộc flow → reply `/menu` hint (không punishment UX).

#### 5.2 Main menu theo role

**Sale:**
```
👋 Xin chào, {displayName}!
Chi nhánh: {branchName}

Bạn muốn làm gì?
```
Buttons (2 cột):
```
[📋 Lead của tôi]  [🔍 Tra khách]
[📊 Báo cáo tôi]   [🏆 Xếp hạng]
```

**Marketing:**
```
👋 Xin chào, {displayName}!
Bạn muốn làm gì?
```
Buttons:
```
[➕ Tạo lead mới]  [🔍 Tra khách]
```

**Admin/super_admin:**
```
👋 Bạn vẫn nhận thông báo qua đây.
Các thao tác quản trị vui lòng dùng website.
```
URL button: `[🔗 Mở CRM]`

#### 5.3 Bot UX conventions

- Parse mode: HTML (giữ nguyên).
- Mọi reply có thao tác → inline keyboard.
- Nút `🏠 Menu` / `⬅ Quay lại` xuất hiện ở mọi list & detail.
- Destructive action (lost) confirm 2 bước.

### 6. Feature flows (Sale & Marketing)

#### 6.1 Lead assigned DM (thay thế template hiện tại)

Extends `emitLeadAssigned`. DM sale:
```
🔔 Lead mới được giao cho bạn

👤 Nguyễn Văn A
📱 0912345678
📍 Cầu Giấy
🏷 Nguồn: Facebook
🏍 Quan tâm: VF3, VF5
🟡 Ưu tiên: Ấm

👉 Mở trong app
```
Buttons:
```
[✅ Tiếp nhận]     [🔥 Đánh dấu Nóng]
[📝 Thêm ghi chú]  [📋 Xem chi tiết]
```

Group noti gọn: `🔔 Lead mới: {cust} ({phone}) → Sale: {displayName}` — **không buttons**.

#### 6.2 `/mylead` — List lead của sale

Tab mapping:
- 🔥 Cần làm = `uncontacted`
- ⏳ Đang xử lý = `{new, contacted, test_drive, negotiation, deposited}`
- ✅ Đã chốt = `{purchased, lost}`

Page size 5. Sort: `priority desc, lastStatusAt desc`.

Layout:
```
📋 Lead của bạn
Tab đang chọn: 🔥 Cần làm (5)

1. 🔴 Nguyễn Văn A — 0912345678 (uncontacted, 2h)
2. 🟡 Trần Thị B — 0987654321 (contacted, hôm qua)
...

Trang 1/2
```
Buttons: tab selector | 1 nút / lead (click → detail) | pagination | menu.

#### 6.3 Lead detail

```
📋 Nguyễn Văn A
📱 0912345678
📍 Cầu Giấy
🏍 VF3, VF5
🟡 Ấm | ⏳ contacted
🏷 Facebook
💬 Sale note: "khách hẹn T7 đến xem xe"
⏰ Update cuối: 2h trước
```
Buttons động theo status hiện tại — ẩn nút status đã qua / không áp dụng:
```
[📞 Đã liên hệ] [🏎 Đã lái thử]
[🤝 Đàm phán]  [💰 Đặt cọc]
[🎉 Chốt xe]   [❌ Mất lead]
[🔥 Nóng] [🟡 Ấm] [🔵 Lạnh]
[📝 Thêm ghi chú] [✏ Sửa thông tin]
[⬅ Quay lại] [🏠 Menu]
```

#### 6.4 Accept / Status / Priority

- **Accept** → `acceptLeadService`, reply `✅ Đã tiếp nhận.` + refresh detail.
- **Status → contacted/test_drive/negotiation/deposited** → `changeStatusService`, refresh detail.
- **Status → lost** → confirm 2 bước → prompt "Nhập lý do (tùy chọn):" → lưu vào session `lost_reason:<id>`. Message text kế tiếp → `changeStatusService(status='lost', note)`. `[Bỏ qua]` → lost không note.
- **Priority** → `changePriorityService`, refresh detail.

#### 6.5 Add sale note

`[📝 Thêm ghi chú]` → session `add_note:<leadId>`, reply:
> ✏️ Bạn muốn ghi chú gì cho lead [tên khách]?
> Nhập trực tiếp tin nhắn tiếp theo. /cancel để hủy.

Message text kế tiếp → `addNoteService(..., 'sale')` → confirm + refresh detail, clear session.

#### 6.6 Close purchase (multi-step)

Session `close_purchase:<leadId>`, 6 steps:

1. **Xe nào?** — buttons từ `vehicleModels` (1/row).
2. **Màu sắc?** — buttons hard-coded (`Đỏ, Xanh, Trắng, Đen, Xám`) + `[Bỏ qua]`.
3. **Giá bán (VNĐ)?** — text input. Parse `42000000` hoặc `42tr` / `42 triệu` (convert × 1_000_000). Validate range 5M ≤ x ≤ 5B.
4. **Phương thức thanh toán?** — `[💵 Tiền mặt]` `[💳 Trả góp]`.
5. **Số hóa đơn (tùy chọn)** — text hoặc `[Bỏ qua]`.
6. **Confirm summary** — `[✅ Xác nhận]` `[↩ Hủy]`.

Confirm → `closePurchaseService` → gửi celebration template đã có + DM cá nhân `🎉 Chúc mừng đã chốt lead... tổng xe tháng này của bạn: N`, clear session.

#### 6.7 Edit info

Session `edit_info:<leadId>`, 3 steps: Tên → Khu vực → Xe quan tâm. Mỗi step có `[Bỏ qua]`. Sau step cuối → `updateLeadInfoService`.

#### 6.8 Customer search (`🔍 Tra khách`)

Session `customer_search`, prompt "Nhập số điện thoại:". Text kế tiếp → lookup `customers` by phone:
- Tìm thấy → summary tên, `totalLeads`, `hasPurchased`, list 3 lead gần nhất + button `[📋 Xem lead hiện tại]` nếu có active.
- Không thấy → reply "Chưa có khách với số này" + (MKT only) `[➕ Tạo lead mới]` shortcut.

#### 6.9 Reports

**📊 Báo cáo cá nhân:**
```
📊 Báo cáo của {displayName} — tháng 04/2026

📥 Lead tiếp nhận: 28
✅ Đã chốt: 9 xe
📈 Close rate: 32% (trung bình branch: 22%)
🔴 Lead nóng đang xử lý: 4
⏰ Lead quá 24h chưa update: 2

Tuần này:
  - Mới: 6 | Chốt: 2
```
Buttons: `[📅 Tháng trước] [🏆 Xếp hạng branch] [🏠 Menu]`.

**🏆 Leaderboard:**
```
🏆 Top Sale chi nhánh Cầu Giấy — tháng 04/2026

🥇 Nguyễn Văn X — 12 xe (close rate 38%)
🥈 Trần Thị Y — 9 xe (32%) 🎯 bạn
🥉 Lê Văn Z — 7 xe (28%)
4. Phạm A — 5 xe
5. Hoàng B — 4 xe
```

Query dữ liệu: mở rộng `reports` module — thêm method `getSaleMonthlyStats(saleId, year, month)` và `getBranchLeaderboard(branchId, year, month)`.

**Định nghĩa metric (chính xác để tránh drift):**
- **Lead tiếp nhận** = số lead có `acceptedAt` rơi trong khoảng tháng (assignedSaleId = sale này).
- **Đã chốt** = số lead với `status = 'purchased'` và `closedAt` trong khoảng tháng.
- **Close rate** = `purchased count / assigned count` trong khoảng tháng, trong đó `assigned count` = số lead được assign cho sale (theo `assignedAt`) trong tháng đó. Làm tròn %.
- **Lead nóng đang xử lý** = count `priority='hot' AND status NOT IN ('purchased','lost')` (tính tại thời điểm hiện tại, không phụ thuộc tháng).
- **Lead quá 24h chưa update** = count `status NOT IN ('purchased','lost') AND now - lastStatusAt > 24h`.
- **Leaderboard sort key** = `purchased count DESC, close rate DESC`.

#### 6.10 Marketing `/newlead` (multi-step)

Session `create_lead`, 8 steps:

1. **Số điện thoại** — text. Validate `^\d{9,11}$`. Check duplicate: nếu `customers.phone` đã tồn tại → warn + `[Xem khách cũ]` `[Tiếp tục tạo]`.
2. **Tên khách** — text.
3. **Khu vực** — text hoặc `[Bỏ qua]`.
4. **Nguồn lead** — buttons từ `leadSources` (active only).
5. **Ưu tiên** — `[🔴 Nóng] [🟡 Ấm] [🔵 Lạnh]`.
6. **Xe quan tâm** — multi-select buttons (toggle ✓). `[Xong]` khi chọn xong.
7. **Giao cho sale nào** — buttons list sales active; nếu MKT có `branchId`, filter theo branch; nếu không, hiện all.
8. **Confirm** — `[✅ Tạo] [↩ Hủy]`.

Confirm → `createLeadService` → reply `✅ Đã tạo lead #X và gán cho sale Y. Sale đã nhận thông báo.`

### 7. Group vs DM (theo quyết định "C")

Nguyên tắc: group = read-only oversight. Mọi thao tác qua DM.

| Event | DM | Group |
|---|---|---|
| Lead assigned | Full template + buttons | Gọn, không buttons |
| Stale 24h | Full + buttons `[📋 Xem] [📞 Đã liên hệ] [🔥 Đã xử lý]` | Gọn (như hiện tại) |
| Hot 3d | Full + buttons như trên | Gọn |
| Hot 3d admin escalate | Text + `[📋 Xem lead]` URL button | — |
| Purchase | Cá nhân DM `🎉 Chúc mừng...` + buttons | Celebration template hiện tại, không buttons |
| Daily/Weekly/Monthly report (scheduled auto) | — (không DM sale — tránh spam; sale chủ động xem qua `/report` theo §6.9) | Giữ nguyên |

### 8. Error handling & edge cases

#### 8.1 Webhook contract

- **Luôn return 200** (kể cả lỗi nội tại) — tránh Telegram retry.
- Validate `X-Telegram-Bot-Api-Secret-Token` header khớp env `TELEGRAM_WEBHOOK_SECRET` — không match → 200 + silent ignore.
- Idempotent: lưu 100 `update_id` gần nhất trong in-memory Map (reset mỗi cold start — chấp nhận được). **Giới hạn đã biết:** Workers chạy nhiều isolate song song — 2 concurrent deliveries cùng `update_id` tới 2 isolate khác nhau có thể đều process. Telegram hiếm khi re-deliver sau 200 thành công → risk thấp, chấp nhận được.

#### 8.2 Unknown / unbound chatID

- ChatId không khớp user → reply:
  > "Chat ID của bạn chưa được liên kết với tài khoản CRM. Vui lòng liên hệ quản trị viên."
- ChatId khớp user `active=false` → reply:
  > "Tài khoản của bạn đã bị vô hiệu hóa. Liên hệ admin."
- Không tạo session, không log chi tiết.

#### 8.3 Permission check

Service layer có sẵn `assertCanChangeStatus`, `assertCanEditLeadInfo`, v.v. Handler catch:
- `NotFoundError` → "Lead này không còn tồn tại hoặc bạn không có quyền xem."
- Permission error → "Bạn không có quyền thực hiện thao tác này."
- Unknown → "Có lỗi xảy ra, vui lòng thử lại. Nếu lặp lại, báo admin."

Log unknown errors qua `console.error` với context `{ chatId, userId, handler, error }`.

#### 8.4 Stale callback

Button cũ → service throw conflict → handler reply:
> "Lead này đã đổi trạng thái. Bấm /mylead để xem danh sách mới nhất."

#### 8.5 Session TTL

- Write session → `expiresAt = now + 30 phút`.
- Đọc session: nếu expired → coi như không có, xóa lazy.
- Cleanup batch: piggy-back vào cron notification dispatcher (5 phút) — `DELETE FROM telegram_sessions WHERE expires_at < now`.

#### 8.6 Rate limit

Không implement app-level — Telegram Bot API giới hạn 30 msg/sec/bot, 1 msg/sec/chat (đủ). `sendTelegramMessage` fail với `Too Many Requests` → log, không retry trong cùng request.

#### 8.7 Bot commands menu (Telegram UI)

Set 1 lần qua deployment script (`setMyCommands`):
```
/menu - Mở menu chính
/mylead - Lead của tôi
/newlead - Tạo lead mới (MKT)
/report - Báo cáo
/cancel - Hủy thao tác
/help - Trợ giúp
```

### 9. Testing strategy

Dùng Miniflare + real D1 (pattern đã có trong `apps/api/src/__tests__`).

**Unit tests** (`telegram/__tests__/router.test.ts`, `session.test.ts`, `keyboards.test.ts`):
- `encodeCallback` / `parseCallback` round-trip với mọi pattern.
- **Callback byte budget:** assert worst-case `callback_data` length < 64 cho mọi pattern trong §3.4.
- Keyboard builders output shape đúng.
- `session.ts` CRUD + TTL expire.

**Integration tests** (`telegram/__tests__/flows.test.ts`):
- Simulate Telegram update payload → POST webhook → assert DB state + outbound payload.
- Mock `sendTelegramMessage` (fetch spy) → assert text + reply_markup.
- Cover:
  - `/start` regression (chatId reply)
  - Accept lead via button
  - Status change happy + stale-lead
  - Add note mid-session (text input)
  - Close purchase 6-step full flow
  - MKT new-lead 8-step flow + duplicate warning
  - `/cancel` clear session
  - Unknown chatId reject

**Manual QA**: doc checklist riêng sau deploy lần đầu.

### 10. Deployment

1. Chạy migration: `telegram_sessions` table + partial unique index `telegramChatId`.
2. `POST https://api.telegram.org/bot<token>/setWebhook` với URL + `secret_token`.
3. `POST .../setMyCommands` với list ở §8.7.
4. Thêm `TELEGRAM_WEBHOOK_SECRET` vào `wrangler.toml` secrets.

Rollback: unset webhook → bot về trạng thái chỉ nhận noti 1-chiều (endpoint cũ vẫn route được `/start`, `/id`).

### 11. Out of scope (YAGNI)

- ❌ Admin/super_admin thao tác qua bot.
- ❌ Bulk import qua bot.
- ❌ Rich media (ảnh, voice-to-text).
- ❌ Đa ngôn ngữ (chỉ tiếng Việt).
- ❌ Re-assign / transfer lead qua bot.
- ❌ Branch switching / multi-branch user.
- ❌ Push notification opt-out per user.
- ❌ Usage analytics.
- ❌ Verification token binding (đã chọn trust-chatId).
- ❌ Custom date range report qua bot.

Nếu cần sau → spec mới, không nhét vào plan này.

## Open Questions

Không còn — mọi quyết định đã thống nhất trong brainstorming session.

## References

- Telegram Bot API: https://core.telegram.org/bots/api
- Existing telegram code: [apps/api/src/modules/telegram/webhook.ts](apps/api/src/modules/telegram/webhook.ts), [packages/telegram/src/](packages/telegram/src/)
- Relevant services reused: [apps/api/src/modules/leads/service.ts](apps/api/src/modules/leads/service.ts), [apps/api/src/modules/customers/](apps/api/src/modules/customers/), [apps/api/src/modules/reports/](apps/api/src/modules/reports/)
- DB schema: [packages/db/src/schema.ts](packages/db/src/schema.ts)
