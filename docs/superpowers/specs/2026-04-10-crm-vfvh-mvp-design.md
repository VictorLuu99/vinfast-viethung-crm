# CRM VinFast Việt Hùng — MVP Phase 1 Design Spec

**Ngày:** 2026-04-10
**Trạng thái:** Draft (chờ review)
**Mục tiêu MVP:** Chống rơi lead + thúc Sale chăm khách

---

## 1. Bối cảnh & Mục tiêu

### 1.1. Bối cảnh

Doanh nghiệp bán xe máy điện VinFast có 6 cơ sở (CS1–CS6), mỗi cơ sở có 3–5 sale (tổng ~13 sale đang hoạt động). Hiện đang quản lý khách hàng bằng 1 file Google Sheet dùng chung (`CSKH_VINFAST_VIET_HUNG_T4_2026.xlsx`) với 4 sheet: Dữ liệu KH / Dashboard / Hiệu suất Sale / Chăm sóc lại.

**Nỗi đau:**
- 33% lead rơi (74 "Chưa cập nhật" + 45 "Chưa tiếp nhận" trong tổng 365 khách T3/2026)
- Tỉ lệ chốt toàn hệ thống chỉ 6% (21 xe / 331 KH) — ngành trung bình 10–15%
- 6/13 sale có tỉ lệ chốt 0% trong tháng
- Sale không mở sheet hàng ngày → không thấy lead được giao
- Marketing phải nhắc sale thủ công qua chat → tốn công, dễ bỏ sót
- Admin khó theo dõi hiệu suất cross-branch

### 1.2. Mục tiêu MVP Phase 1

Ưu tiên số 1: **Chống rơi lead + tự động thúc Sale**. Cụ thể:

1. Giảm tỉ lệ "Chưa cập nhật" từ 33% xuống dưới 15%
2. Tăng tỉ lệ chốt lên ≥10%
3. Mọi lead được giao phải có response trong 24h (nếu không → cảnh báo)
4. Admin & CEO có dashboard realtime, không cần nhắc Sale thủ công

### 1.3. Phạm vi KHÔNG nằm trong MVP

| Không có | Lý do |
|---|---|
| SMS/email notification | Telegram đã đủ |
| FB Ads API auto-import | Phase 2, cần Business Manager permission |
| Zalo OA auto-import | Phase 2 |
| AI suggest action | Không cần cho mục tiêu MVP |
| Commission calculation | Cần rule kinh doanh rõ hơn, để phase 2 |
| Inventory/kho xe | Ngoài phạm vi CRM |
| App mobile native | Web responsive đã đủ |
| Mass SMS/Zalo gửi hàng loạt | Phase 2 |
| Workflow automation builder | Rule cứng trong code đủ |
| Multi-language | Tiếng Việt duy nhất |
| Custom permission matrix | 4 role cố định đủ |

---

## 2. Tech stack & Architecture

### 2.1. Hạ tầng (Cloudflare full-stack)

| Thành phần | Công nghệ | Vai trò |
|---|---|---|
| Frontend | Cloudflare Pages + React 18 + Vite + TypeScript + Tailwind + shadcn/ui + TanStack Query + TanStack Router | SPA |
| API | 1 Cloudflare Worker với Hono framework | REST API + cron handlers |
| Database | Cloudflare D1 (SQLite) + Drizzle ORM | Dữ liệu quan hệ |
| File storage | Cloudflare R2 | Avatar, import file Excel |
| Scheduled jobs | Cloudflare Cron Triggers (`scheduled` handler) | 5 cron schedules |
| Notification | Telegram Bot API qua `fetch()` | DM + group |
| Auth | JWT (HS256) + httpOnly cookie, password PBKDF2-SHA256 Web Crypto | Không dùng IdP |
| Validation | Zod (share schema FE-BE) | Type-safe I/O |
| Testing | Vitest + Miniflare + Playwright | Unit + integration + e2e |

**Quan trọng:** Cloudflare Workers KHÔNG hỗ trợ `setInterval`/`setTimeout` persistent. Dùng **Cron Triggers** trong `wrangler.toml` là cách chuẩn cho scheduled jobs.

### 2.2. Architecture approach — Monolith Worker + Cron

```
┌─────────────┐         ┌────────────────┐       ┌──────────┐
│  Pages      │ ──API──►│  1 Worker      │──SQL─►│   D1     │
│  React+Vite │         │  (Hono router) │       └──────────┘
└─────────────┘         │                │──File►┌──────────┐
                        │                │       │   R2     │
                        │ Cron triggers  │       └──────────┘
                        │ ├ 5m: noti     │──HTTP►┌──────────┐
                        │ ├ 15m: stale   │       │Telegram  │
                        │ ├ 8h: daily    │       │Bot API   │
                        │ ├ T2 8h: week  │       └──────────┘
                        │ └ 1st 8h: mon  │
                        └────────────────┘
```

**Lý do chọn monolith:**
- Quy mô 30–50 user, 1 Worker dư sức (handle ~50K req/phút)
- Ship nhanh, ít moving parts, rẻ (free tier đủ)
- Reliability notification giải quyết bằng `notification_log` trong D1 (self-retry cron), không cần Cloudflare Queues

### 2.3. Cấu trúc monorepo

```
crm-vfvh/
├── apps/
│   ├── web/              # Pages (React + Vite)
│   └── api/              # Worker (Hono)
├── packages/
│   ├── shared/           # Zod schemas + types dùng chung FE-BE
│   ├── db/               # Drizzle schema + migrations
│   └── telegram/         # Telegram client + message templates
├── scripts/
│   └── import-sheet.ts   # One-off migration từ Excel
└── docs/
```

**Package manager:** pnpm workspaces.

### 2.4. Nguyên tắc thiết kế code

- **Single source of truth:** Zod schema trong `packages/shared` dùng cả FE form validation và BE request validation
- **Module isolation:** Mỗi module trong `apps/api/src/modules/*` có `routes.ts`, `service.ts`, `repo.ts`, `access.ts`, `schemas.ts`
- **Routes không business logic:** Chỉ parse/validate/response, logic nằm ở `service.ts`
- **Service không biết HTTP:** Không dùng `c.req`/`c.json`, nhận deps qua tham số → dễ unit test
- **DB access chỉ qua repo:** Service không query SQL trực tiếp
- **Cross-module qua service:** Module A import `B/service.ts`, không import `B/repo.ts`

---

## 3. Data model (D1 schema)

Tổng 11 bảng. Dùng Drizzle ORM, migration forward-only.

### 3.1. Bảng hệ thống & phân quyền

#### `branches`
```sql
id TEXT PK                    -- ulid
code TEXT UNIQUE NOT NULL     -- 'CS1', 'CS2'...
name TEXT NOT NULL            -- 'Việt Hùng - CS1'
address TEXT
telegram_group_id TEXT        -- chat_id group CS (daily report)
active INTEGER DEFAULT 1
created_at INTEGER NOT NULL
updated_at INTEGER NOT NULL
```

#### `users`
```sql
id TEXT PK                        -- ulid
username TEXT UNIQUE NOT NULL     -- 'linh.cs5', a-z 0-9 . _, 3-32 chars
password_hash TEXT NOT NULL       -- PBKDF2-SHA256 100k iterations + salt
must_change_password INTEGER DEFAULT 1
full_name TEXT NOT NULL           -- 'Chị Linh'
display_name TEXT NOT NULL        -- 'Chị Linh - CS5' (dropdown, báo cáo)
role TEXT NOT NULL                -- 'super_admin' | 'admin' | 'marketing' | 'sale'
branch_id TEXT FK branches(id)    -- NULL với super_admin + marketing
telegram_chat_id TEXT             -- DM chat_id (user /start bot để lấy)
telegram_username TEXT
phone TEXT
active INTEGER DEFAULT 1
created_at INTEGER NOT NULL
updated_at INTEGER NOT NULL
```

**Ràng buộc role ↔ branch:**
- `super_admin`: `branch_id = NULL`
- `marketing`: `branch_id = NULL` (central team)
- `admin`: `branch_id = NOT NULL`
- `sale`: `branch_id = NOT NULL`

### 3.2. Bảng danh mục

#### `lead_sources`
```sql
id TEXT PK                  -- 'fb_ads', 'zalo', 'comment_fb'...
name TEXT NOT NULL          -- 'FB Ads', 'Zalo OA'
icon TEXT
sort_order INTEGER DEFAULT 0
active INTEGER DEFAULT 1
```

Seed values (khớp sheet cũ): `fb_ads`, `comment_fb`, `inbox_fb`, `zalo`, `call_in`, `website`, `referral`, `tiktok`, `event`, `old_customer`, `carry_over`

#### `vehicle_models`
```sql
id TEXT PK                  -- 'feliz-2025', 'evo-max'...
name TEXT NOT NULL          -- 'Feliz 2025'
category TEXT               -- 'scooter' | 'motorbike'
base_price INTEGER          -- VND
active INTEGER DEFAULT 1
sort_order INTEGER DEFAULT 0
```

Seed values: Feliz 2025, Evo Max, Evo Grand, Klara S, Klara A2, Vento Neo, Theon S, Feliz S, Tempest, etc.

### 3.3. Bảng CORE — Leads & Customers

#### `customers`
```sql
id TEXT PK                           -- ulid
phone TEXT UNIQUE NOT NULL           -- normalized '+84985880986'
full_name TEXT
area TEXT                            -- 'Phúc Yên', 'Thạch Đà'...
notes TEXT                           -- ghi chú gộp qua nhiều lần
first_seen_at INTEGER NOT NULL
last_seen_at INTEGER NOT NULL
total_leads INTEGER DEFAULT 0
has_purchased INTEGER DEFAULT 0
created_at INTEGER NOT NULL
updated_at INTEGER NOT NULL
```

#### `leads`
```sql
id TEXT PK                           -- ulid (time-ordered)
customer_id TEXT NOT NULL FK customers(id)
branch_id TEXT FK branches(id)       -- CS phụ trách, có thể NULL khi chưa assign
assigned_sale_id TEXT FK users(id)   -- có thể NULL khi mới tạo
source_id TEXT FK lead_sources(id)
status TEXT NOT NULL                 -- enum
priority TEXT NOT NULL DEFAULT 'warm' -- 'hot' | 'warm' | 'cold'
received_at INTEGER NOT NULL         -- NGÀY NHẬN
assigned_at INTEGER                  -- MKT gán Sale
accepted_at INTEGER                  -- Sale bấm 'Tiếp nhận'
last_status_at INTEGER NOT NULL      -- lần cuối status thay đổi (cho stale detection)
sale_note TEXT                       -- ghi chú Sale tổng hợp (latest)
admin_note TEXT                      -- ghi chú Admin/Marketing
closed_at INTEGER                    -- khi purchased/lost
created_by TEXT NOT NULL FK users(id)
created_at INTEGER NOT NULL
updated_at INTEGER NOT NULL

INDEX idx_leads_sale_status (assigned_sale_id, status)
INDEX idx_leads_branch_status (branch_id, status)
INDEX idx_leads_last_status (last_status_at)
INDEX idx_leads_priority_status (priority, status)
INDEX idx_leads_customer (customer_id)
```

**Status enum (12 trạng thái + 1 computed):**
- `uncontacted` — Chưa tiếp nhận. **Đây là trạng thái mặc định của mọi lead mới tạo, kể cả khi đã assign Sale ngay lúc tạo.** Lead ở `uncontacted` đồng nghĩa với: chưa có ai trong team Sale bấm nút "Tiếp nhận" để xác nhận đã tiếp quản. Không liên quan đến việc đã có `assigned_sale_id` hay chưa.
- `new` — Nhận thông tin. Sale đã bấm "Tiếp nhận" (POST /accept) và chính thức tiếp quản lead. Đây là status chuyển tiếp trước khi có diễn biến cụ thể (Không gọi được / Cân nhắc / Đến cửa hàng...).
- `no_answer` — Không gọi được
- `considering` — Cân nhắc thêm
- `visited` — Đến cửa hàng
- `closing` — Đang chốt
- `installment` — Trả góp
- `deposit` — Cọc xe
- `waiting_stock` — Đợi hàng về
- `purchased` — Đã mua (terminal)
- `lost` — Không mua (terminal)
- `stale` — Chưa cập nhật (computed, không lưu cột, tính qua `last_status_at < now - 24h`)

#### `lead_vehicle_interests` (N-N)
```sql
lead_id TEXT FK leads(id) ON DELETE CASCADE
vehicle_model_id TEXT FK vehicle_models(id)
PRIMARY KEY (lead_id, vehicle_model_id)
```

### 3.4. Bảng HOẠT ĐỘNG & AUDIT

#### `lead_activities`
```sql
id TEXT PK                           -- ulid
lead_id TEXT NOT NULL FK leads(id) ON DELETE CASCADE
user_id TEXT NOT NULL FK users(id)
type TEXT NOT NULL                   -- enum
from_value TEXT                      -- JSON snapshot trước
to_value TEXT                        -- JSON snapshot sau
content TEXT                         -- free text (note content)
created_at INTEGER NOT NULL

INDEX idx_activities_lead_created (lead_id, created_at DESC)
```

**Activity type enum:**
`created | assigned | accepted | status_changed | priority_changed | sale_note_added | admin_note_added | reassigned | merged | telegram_sent`

### 3.5. Bảng HÓA ĐƠN (MVP Mức 1)

#### `lead_purchases`
```sql
lead_id TEXT PK FK leads(id) ON DELETE CASCADE
vehicle_model_id TEXT NOT NULL FK vehicle_models(id)
color TEXT
sale_price INTEGER NOT NULL          -- VND
payment_method TEXT NOT NULL         -- 'cash' | 'installment'
invoice_number TEXT                  -- số HĐ tay (optional)
purchased_at INTEGER NOT NULL
created_by TEXT NOT NULL FK users(id)
created_at INTEGER NOT NULL
```

Tách bảng riêng (không nhồi field vào `leads`) để giữ `leads` tinh gọn và mở rộng Mức 2 dễ (chỉ cần đổi 1-1 → 1-N).

### 3.6. Bảng NOTIFICATION & SETTINGS

#### `notification_log`
```sql
id TEXT PK                           -- ulid
type TEXT NOT NULL                   -- enum
target_chat_id TEXT NOT NULL         -- Telegram chat_id
target_user_id TEXT FK users(id)     -- NULL nếu target là group
related_lead_id TEXT FK leads(id)    -- optional
payload TEXT NOT NULL                -- JSON message content đã format
status TEXT NOT NULL DEFAULT 'pending' -- 'pending' | 'sent' | 'failed' | 'skipped'
attempts INTEGER NOT NULL DEFAULT 0
last_error TEXT
scheduled_at INTEGER NOT NULL
sent_at INTEGER
created_at INTEGER NOT NULL

INDEX idx_notif_dispatch (status, scheduled_at)
INDEX idx_notif_lead_type (related_lead_id, type, created_at)
```

**Notification type enum:**
`lead_assigned | lead_stale_24h | lead_stale_24h_group | lead_hot_3d | lead_hot_3d_admin | lead_hot_3d_group | daily_report_cs | daily_report_ceo | weekly_report_cs | weekly_report_ceo | monthly_report_ceo | purchase_celebration_cs | purchase_celebration_ceo`

#### `system_settings`
```sql
key TEXT PK
value TEXT NOT NULL
updated_at INTEGER NOT NULL
```

Keys dự kiến: `stale_threshold_hours` (default 24), `hot_lead_days` (default 3), `ceo_group_chat_id`, `daily_report_hour_vn` (default 8), `purchase_celebration_enabled` (default 1)

### 3.7. Quan hệ tổng thể

```
branches ──< users (sales, admins)
         └──< leads ──< lead_activities
                  ├──< lead_vehicle_interests >── vehicle_models
                  └──< lead_purchases
customers ──< leads
users ────< leads (assigned_sale_id, created_by)
users ────< lead_activities (user_id)
```

---

## 4. Modules & API design

### 4.1. Module map (8 modules)

| Module | Trách nhiệm | Phụ thuộc |
|---|---|---|
| `auth` | Login, logout, đổi mật khẩu, `/me`, bind Telegram | users |
| `users` | CRUD user, gán branch, reset password | users, branches |
| `branches` | CRUD branch, gán group Telegram | branches |
| `leads` | CRUD lead, assign, accept, status, note, merge | leads, customers, activities |
| `customers` | Search by phone, lịch sử, merge | customers |
| `reports` | Dashboard, Hiệu suất Sale, Leaderboard, Chăm sóc lại | leads (read) |
| `notifications` | Log noti, dispatch cron, format message, Telegram client | notification_log |
| `imports` | Upload Excel, validate, preview, commit | leads, customers |

### 4.2. Cấu trúc 1 module

```
modules/leads/
├── routes.ts          # Hono router, validate bằng Zod
├── service.ts         # Business logic pure functions
├── repo.ts            # Drizzle queries
├── events.ts          # Emit noti → insert notification_log
├── access.ts          # RBAC guards
└── schemas.ts         # Zod schemas (re-export từ shared)
```

### 4.3. REST API endpoints

Prefix: `/api/v1`

**Auth:**
```
POST   /auth/login              { username, password }
POST   /auth/logout
GET    /auth/me
POST   /auth/change-password    { oldPassword, newPassword }
POST   /auth/bind-telegram      { telegramChatId }
```

**Users:**
```
GET    /users?role=&branchId=&active=
POST   /users                   (super_admin only)
PATCH  /users/:id
DELETE /users/:id               (soft delete, set active=0)
POST   /users/:id/reset-password
GET    /users/sales-with-load   # dropdown cho MKT assign
```

**Branches:**
```
GET    /branches
POST   /branches                (super_admin)
PATCH  /branches/:id
```

**Leads:**
```
GET    /leads?status=&priority=&branchId=&saleId=&source=&q=&dateFrom=&dateTo=&page=&pageSize=&sort=
POST   /leads                   # MKT/Admin tạo, có duplicateWarning
GET    /leads/:id               # detail + activities + vehicle interests
PATCH  /leads/:id               # edit info (whitelist theo role)
POST   /leads/:id/assign        { saleId }
POST   /leads/:id/accept        # Sale bấm tiếp nhận
POST   /leads/:id/status        { status, note? }
POST   /leads/:id/priority      { priority }
POST   /leads/:id/note          { content, type: 'sale'|'admin' }
POST   /leads/:id/close-purchase { vehicleModelId, color, salePrice, paymentMethod, invoiceNumber? }
GET    /leads/:id/activities
POST   /leads/merge             { primaryLeadId, mergeLeadIds[] }
```

**Customers:**
```
GET    /customers/by-phone?phone=
GET    /customers/:id
```

**Reports:**
```
GET    /reports/dashboard?branchId=&dateFrom=&dateTo=
GET    /reports/sales-performance?branchId=&dateFrom=&dateTo=
GET    /reports/leaderboard?dateFrom=&dateTo=
GET    /reports/follow-up-needed
GET    /reports/stale-leads
```

**Imports:**
```
POST   /imports/preview         # upload Excel, trả preview + lỗi validate
POST   /imports/commit
GET    /imports/:id
```

**Settings & catalogs:**
```
GET    /settings
PATCH  /settings                (super_admin)
GET    /lead-sources
POST   /lead-sources            (admin+)
PATCH  /lead-sources/:id
GET    /vehicle-models
POST   /vehicle-models          (admin+)
PATCH  /vehicle-models/:id
```

**Telegram webhook:**
```
POST   /telegram/webhook        # bot đăng ký webhook về đây
```

### 4.4. Cron triggers

Config trong `wrangler.toml`:
```toml
[triggers]
crons = [
  "*/5 * * * *",    # dispatch notification_log pending
  "*/15 * * * *",   # check stale leads
  "0 1 * * *",      # 8:00 VN daily report
  "0 1 * * 1",      # Monday 8:00 VN weekly
  "0 1 1 * *"       # 1st 8:00 VN monthly
]
```

Một `scheduled` handler route theo `event.cron` string.

### 4.5. RBAC matrix

| Action | SuperAdmin | Admin own CS | Admin other CS | Marketing | Sale own lead |
|---|---|---|---|---|---|
| View leads | ✅ all | ✅ | ✅ read | ✅ all | ✅ own |
| Create lead | ✅ | ✅ | ❌ | ✅ | ❌ |
| Edit lead info (tên, SDT, area, source, xe, priority, admin note) | ✅ | ✅ | ❌ | ✅ | ❌ |
| Assign/reassign Sale | ✅ | ✅ | ❌ | ✅ | ❌ |
| Update status pipeline | ✅ | ✅ | ❌ | ❌ | ✅ |
| Add sale note | ✅ | ✅ | ❌ | ❌ | ✅ |
| Close purchase | ✅ | ✅ | ❌ | ❌ | ✅ |
| View dashboard | ✅ full | ✅ full | ✅ read | ✅ full | ✅ own + leaderboard |
| Manage users | ✅ | ✅ (sales own CS) | ❌ | ❌ | ❌ |
| Manage branches/settings | ✅ | ❌ | ❌ | ❌ | ❌ |

---

## 5. Luồng chính

### 5.1. Luồng A — Tạo lead mới (Marketing)

1. MKT mở form "Thêm lead"
2. Gõ SDT → FE debounce 400ms → `GET /customers/by-phone` → nếu trùng hiển thị banner vàng + danh sách lead cũ
3. Điền tên, khu vực, nguồn, xe quan tâm, ưu tiên
4. (Optional) Chọn Sale — dropdown có cột "đang chăm N lead", sort load tăng dần
5. Submit → `POST /leads`
   - Normalize phone → `+84...`
   - Upsert `customers`
   - Insert `leads` với **status = `uncontacted`** (luôn luôn, bất kể có assign Sale hay không — chỉ Sale bấm `/accept` mới chuyển sang `new`)
   - Insert `lead_activities { type: 'created' }`
   - Nếu đã chọn Sale lúc tạo → insert activity `{ type: 'assigned' }` + insert `notification_log { type: 'lead_assigned' }` → Sale nhận DM → mở app bấm "Tiếp nhận" → status chuyển `uncontacted` → `new`
6. Nếu duplicate → MKT chọn [Gộp vào khách cũ] / [Tạo riêng]

### 5.2. Luồng B — Sale tiếp nhận & update status

1. Sale nhận DM Telegram → click deep link → `/leads/:id`
2. Xem thông tin + timeline → bấm `[✅ Tiếp nhận]` → `POST /accept`
   - Yêu cầu lead hiện có `status = 'uncontacted'`, nếu không → 400
   - Set `accepted_at = now`, chuyển `status = 'new'`, set `last_status_at = now`
   - Insert activity `{ type: 'accepted' }`
3. Gọi khách → về app → bấm `[Đổi trạng thái]` → `POST /status { status, note }`
   - Cập nhật `status`, `last_status_at`, insert activity
   - Reset stale timer
4. Nếu status = `purchased` → redirect sang modal "Chốt xe" (Luồng D)

**`last_status_at` được reset mỗi thao tác Sale** → chống rơi chính xác.

### 5.3. Luồng C — Cron chống rơi lead

**Cron `*/15`** → `leads.checkStaleAndNotify()`:

Query 1 — Lead 24h không update:
```sql
SELECT * FROM leads
WHERE status NOT IN ('purchased','lost')
  AND last_status_at < now - 24h
  AND NOT EXISTS (
    SELECT 1 FROM notification_log
    WHERE related_lead_id = leads.id
      AND type = 'lead_stale_24h'
      AND created_at > now - 24h
  )
```
→ Với mỗi lead: insert 2 noti (DM Sale + group CS).

Query 2 — Lead 🔴 Nóng > 3 ngày không có diễn biến:
```sql
SELECT * FROM leads
WHERE priority = 'hot'
  AND status NOT IN ('purchased','lost','closing','deposit','installment')
  AND last_status_at < now - 3d
  AND NOT EXISTS (
    SELECT 1 FROM notification_log
    WHERE related_lead_id = leads.id
      AND type = 'lead_hot_3d'
      AND created_at > now - 24h
  )
```
→ Insert 3 noti: DM Sale + DM Admin CS + group CS.

**Cron `*/5`** → `notifications.dispatchPending()`:
1. `SELECT ... WHERE status='pending' AND attempts<3 AND scheduled_at<=now LIMIT 50`
2. Với mỗi: fetch Telegram Bot API → `sent` hoặc `attempts+=1`, nếu `attempts>=3` → `failed`

**Chống spam:** Clause `NOT EXISTS ... > now - 24h` đảm bảo mỗi lead bị bắn tối đa 1 lần/ngày/loại cảnh báo.

### 5.4. Luồng D — Sale chốt xe (Close purchase)

1. Sale đổi status → `purchased` → FE modal bắt buộc nhập: dòng xe, màu, giá, hình thức, số HĐ, ngày chốt
2. `POST /leads/:id/close-purchase`
3. Transaction D1:
   - Insert `lead_purchases`
   - Update `leads.status='purchased', closed_at=now, last_status_at=now`
   - Update `customers.has_purchased=1`
   - Insert activity `status_changed`
4. Emit `lead.purchased` → insert 2 noti `purchase_celebration` (group CS + group CEO)

### 5.5. Luồng E — Báo cáo ngày (8h sáng VN)

Cron `0 1 * * *` → `reports.sendDailyReports()`:
1. Với mỗi active branch: tính (lead mới hôm qua, chốt hôm qua, nóng chưa chốt, quá 24h, chưa tiếp nhận) → insert `daily_report_cs` → group CS
2. Tổng toàn hệ thống cho CEO: gộp số liệu 6 CS + top 3 sale + CS nào lead rơi nhiều nhất → insert `daily_report_ceo` → group CEO chat_id

Template daily report bắt đầu với:
```
📊 BÁO CÁO NGÀY — CS5 Việt Hùng
📅 14/04/2026

HÔM QUA:
✅ Chốt: 2 xe
📥 Lead mới: 8
📞 Đã tiếp nhận: 7/8

TỒN ĐỌNG:
🔴 Lead Nóng chưa chốt: 4
⏰ Lead quá 24h không update: 2
⚠️ Lead chưa tiếp nhận: 1
```

### 5.5.bis. Luồng E' — Báo cáo tuần & tháng

**Cron `0 1 * * 1` (Thứ 2 8h VN)** → `reports.sendWeeklyReports()`:
Dùng cùng logic và KPI như daily nhưng gộp theo cửa sổ 7 ngày trước (Thứ 2 tuần trước → CN vừa qua).

Với mỗi active branch — insert `notification_log { type: 'weekly_report_cs' }` → group CS:
- **Tổng quan tuần:** lead mới, chốt, tỉ lệ chốt tuần, so sánh với tuần trước (±%)
- **Top 3 Sale của CS:** tên + số chốt + tỉ lệ
- **Lead Nóng còn tồn cuối tuần**
- **Lead rơi > 24h cuối tuần**

Tổng hệ thống — insert `notification_log { type: 'weekly_report_ceo' }` → CEO group:
- Tổng 6 CS + xếp hạng CS theo tỉ lệ chốt
- Top 5 Sale toàn hệ thống
- CS cần can thiệp (tỉ lệ chốt <5% hoặc lead rơi >20%)

**Cron `0 1 1 * *` (mùng 1 mỗi tháng 8h VN)** → `reports.sendMonthlyReports()`:
Window = tháng trước (từ 00:00 ngày 1 đến 23:59 ngày cuối tháng).

Chỉ bắn 1 noti `monthly_report_ceo` → CEO group (không bắn từng CS vì dashboard app đã đủ cho Admin CS):
- Tổng tháng: tổng lead, đã chốt, tỉ lệ chốt tháng, so sánh tháng trước
- Breakdown theo CS (bảng 6 dòng)
- Top 5 Sale xuất sắc
- Breakdown nguồn lead (nguồn nào hiệu quả nhất — chốt/nhận)
- Breakdown dòng xe đã chốt
- Cảnh báo: lead rơi tồn đọng đầu tháng mới

**Ghi chú thực thi:**
- 3 loại report (daily/weekly/monthly) **dùng chung** một helper `computeReportMetrics(window, scope)` → chỉ khác cửa sổ thời gian + scope (per-branch / global) + template message.
- Tất cả đều đi qua `notification_log` và được gửi bởi cron `*/5` dispatcher (không gửi trực tiếp trong cron báo cáo) → reliable retry + idempotency như daily.
- Idempotency guard: trước khi insert noti weekly/monthly, check `NOT EXISTS notification_log WHERE type=? AND created_at > scheduled_window_start` để tránh trùng nếu cron chạy lại.

### 5.6. Luồng F — Cảnh báo trùng SDT & gộp khách

1. Luồng A phát hiện `customer.phone` đã tồn tại → trả `duplicateWarning` với danh sách lead cũ
2. FE modal: [Gộp vào khách cũ] / [Tạo riêng] / [Hủy]
3. Nếu gộp: POST /leads với `customerId` hiện có → reuse customer_id, insert lead mới, `customers.total_leads += 1`
4. Không bao giờ tự động merge → MKT quyết định tỉnh táo

### 5.7. Event summary

| Event | Trigger | Side effect |
|---|---|---|
| `lead.created` | POST /leads | activity |
| `lead.assigned` | assign / reassign | activity + DM sale |
| `lead.accepted` | POST /accept | activity |
| `lead.status_changed` | POST /status | activity + reset stale timer |
| `lead.priority_changed` | POST /priority | activity |
| `lead.purchased` | POST /close-purchase | activity + celebration noti |
| `lead.stale_24h` | Cron /15m | DM sale + group CS (max 1/ngày). Loại trừ leads đã `purchased` hoặc `lost`. |
| `lead.hot_3d` | Cron /15m | DM sale + DM admin + group CS (max 1/ngày). Chỉ áp dụng lead `priority='hot'` VÀ loại trừ `purchased`, `lost`, `closing`, `deposit`, `installment` (đang tiến triển tích cực thì không escalate). |
| `lead.merged` | POST /merge | activity |

---

## 6. UI/UX design

### 6.1. Design system

| Thuộc tính | Lựa chọn |
|---|---|
| Component lib | shadcn/ui |
| Icon | lucide-react |
| Font | Inter + Be Vietnam Pro |
| Màu chủ đạo | VinFast blue #0066FF, đỏ #EF4444, xanh #10B981, vàng #F59E0B |
| Status chip | 12 màu theo enum status |
| Priority | 🔴 Nóng / 🟡 Ấm / 🔵 Lạnh |
| Responsive | Mobile-first (Sale) |
| Dark mode | Có (toggle, default system) |
| Language | Tiếng Việt duy nhất |

### 6.2. App shell

- **TopBar 56px:** Logo / Breadcrumb / 🔔 notification badge / 🌙 theme / Avatar menu
- **Sidebar 240px desktop:** Nav theo role
- **Mobile:** Sidebar ẩn, bottom tab bar 5 item cho Sale (Home / Lead / BXH / Care / Tôi)
- **Avatar menu:** Hồ sơ / Kết nối Telegram / Đổi mật khẩu / Đăng xuất

### 6.3. Sidebar theo role

**SuperAdmin (CEO):** Tổng quan / Lead / Khách hàng / Báo cáo / Xếp hạng / Cơ sở / Nhân sự / Cài đặt
**Admin (CS):** Tổng quan CS / Lead / Khách hàng / Báo cáo CS / Xếp hạng / Nhân sự CS
**Marketing:** Tổng quan / Lead / Nhập lead mới / Chăm sóc lại / Báo cáo
**Sale:** Hôm nay / Lead của tôi / Cần chăm sóc / Xếp hạng / Tôi

### 6.4. Các page chính

**Home CEO/SuperAdmin:**
- 5 KPI card (Tổng KH / Đã chốt / Tỉ lệ / Nóng tồn / Rơi 24h)
- Bar chart so sánh 6 CS
- Donut pipeline + horizontal bar nguồn lead
- Widget "Điểm nóng cần xem" (alert nhắm hành động)

**Home Admin CS:** Tương tự CEO nhưng default filter own CS, có toggle xem cả 6 CS (read). Widget "Sale của tôi" có nút "Nhắc Sale" gửi DM Telegram manual.

**Home Marketing:**
- Form "Nhập lead nhanh" sticky top
- Table "Lead vừa tạo hôm nay" highlight đỏ nếu >15p chưa tiếp nhận
- Tabs alert: Chưa tiếp nhận / Rơi 24h / Nóng 3d
- Grid workload các Sale (sort load tăng dần)

**Home Sale (mobile-first):**
- Stack card "Cần làm ngay" (chưa tiếp nhận → quá 24h → Nóng chưa chốt)
- Card thành tích tháng (lead / chốt / tỉ lệ / xếp hạng)
- Quick nav: Lead mới / Tất cả lead / Xếp hạng
- Bottom tab 5 item

**Page Danh sách Lead (dùng chung):**
- Bộ lọc: status, priority, CS, Sale, nguồn, ngày, search SDT/tên
- Table desktop / card list mobile
- Row có màu theo priority; cột ngày tô đỏ nếu >24h
- Click row → Drawer bên phải (không rời trang)
- Nút [+ Thêm lead] cho role có quyền
- [Xuất Excel] cho Admin+

**Lead Detail Drawer:**
- Header: priority emoji + tên + SDT + area + nguồn + xe quan tâm
- Actions: đổi status, đổi ưu tiên, reassign, thêm note, chốt xe
- 2 khối note (Sale / Admin)
- Timeline activities
- Section "Khách này đã có N lead trước đó" link

**Page Bảng xếp hạng:**
- Podium top 3 + table khớp sheet HIỆU SUẤT SALE cũ
- Cột xếp hạng: ★★★ / ★★ / ★ / ⚠️ tự tính theo tỉ lệ chốt

**Page Cần chăm sóc (Sale & Admin):**
- Tabs: Chưa tiếp nhận / Quá 24h / Nóng 3d / Cân nhắc thêm >7d / Nhận thông tin >14d
- Card list, click mở drawer

**Page Nhập lead (Marketing):**
- Form lớn + preview bên phải
- Toggle "Nhập nhanh" (SDT + tên + nguồn) vs "Nhập chi tiết"
- SDT auto format, debounce check duplicate

**Page Nhân sự (Admin/SuperAdmin):**
- Table user lọc theo role + CS
- Form thêm user: `full_name`, `display_name` (auto gợi ý `full_name + " - " + CS.code`), `username`, `password`, `role`, `branch` (ẩn nếu role = super_admin/marketing), `phone` (optional)
- Reset password, toggle active

**Page Kết nối Telegram (self-service):**
1. Bấm "Mở bot" → `t.me/vfvh_crm_bot?start=<one-time-token>`
2. Bot lưu chat_id qua webhook
3. App poll `/auth/me` 3s → thấy chat_id → ✅
4. Test message chào mừng

**Page Import dữ liệu (one-time, ẩn dưới Settings):**
SuperAdmin upload Excel → preview mapping → validate → commit → progress + log lỗi.

### 6.5. Tổng số page theo role

| Role | Số page |
|---|---|
| SuperAdmin | 11 |
| Admin | 9 |
| Marketing | 7 |
| Sale | 5 |

---

## 7. Non-functional requirements

### 7.1. Authentication

**Tạo tài khoản:** Admin/SuperAdmin vào "Nhân sự" → [+ Thêm user] → nhập `full_name`, `username` (a-z 0-9 . _, 3–32 ký tự), password ban đầu, role, branch.

Username + password đưa cho nhân viên → họ login lần đầu → app bắt buộc `/change-password` (do `must_change_password=1`).

**Luồng login:**
```
POST /auth/login { username, password }
  1. Lookup user WHERE username=? AND active=1
  2. Verify password: PBKDF2-SHA256 100k iterations, Web Crypto API
  3. Tạo JWT { sub, role, branchId, exp: now+7d }, HS256
  4. Set-Cookie: auth=<jwt>; HttpOnly; Secure; SameSite=Strict; Max-Age=604800
  5. Nếu must_change_password=1 → FE redirect /change-password
```

**Middleware `requireAuth`:**
1. Đọc cookie `auth`
2. Verify JWT signature + exp
3. Set `c.var.user` cho handler dùng

**Password policy:** Tối thiểu 6 ký tự, không yêu cầu phức tạp (hoa, thường, special) — giảm friction cho Sale. Không auto-expire.

**Endpoint auth:**
```
POST /auth/login
POST /auth/logout
GET  /auth/me
POST /auth/change-password
POST /auth/bind-telegram
```

### 7.2. RBAC enforcement — 3 tầng

**Tầng 1 — Route decorator:**
```ts
leadsRouter.post('/', requireAuth, requireRole('super_admin','admin','marketing'), handler)
```

**Tầng 2 — Service access check (`access.ts`):**
```ts
export function canEditLead(user: User, lead: Lead): boolean {
  if (user.role === 'super_admin') return true
  if (user.role === 'marketing') return true
  if (user.role === 'admin') return user.branchId === lead.branchId
  if (user.role === 'sale') return user.id === lead.assignedSaleId
  return false
}
```

**Tầng 3 — Query scoping repo:**
```ts
function scopeByUser(query, user) {
  if (user.role === 'sale') return query.where(eq(leads.assignedSaleId, user.id))
  return query
}
```

**Field whitelist theo role:** `PATCH /leads/:id` dùng Zod schema khác nhau cho role khác nhau — Sale không thể smuggle `assignedSaleId`, Marketing không thể smuggle `status`.

### 7.3. Input validation & security

- **Zod schema** cho mọi endpoint body/query, share từ `packages/shared`
- **Phone normalization** trong schema: transform mọi format → `+84...`
- **XSS:** React auto-escape, note render plain text + `<br>`-replace newline, không render raw HTML
- **SQL injection:** Drizzle parameterized 100%, không string concat
- **CSRF:** Cookie `SameSite=Strict` đủ cho CRM nội bộ
- **Secrets:** `wrangler secret put` cho `JWT_SECRET` (32 bytes random), `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`

### 7.4. Audit

`lead_activities` là audit log chính cho mọi thao tác trên lead. Các hành động admin khác (tạo user, đổi settings, import data) → log structured JSON qua `console.log`, tra qua `wrangler tail` khi cần.

### 7.5. Testing strategy

| Loại | Tool | Target | Khi nào |
|---|---|---|---|
| Unit | Vitest | Service + pure functions (access, validators, formatters) | Mọi commit |
| Integration | Vitest + Miniflare (mock D1/R2) | Routes + real DB + mock Telegram | Mọi commit |
| E2E | Playwright | 5 luồng chính (login, create lead, update status, close purchase, báo cáo cron) | Trước release |
| Smoke prod | Playwright | Login + GET home | Sau deploy |

**Test fixture:** `packages/db/seeds/test.ts` có 6 branches, 15 users đủ 4 role, 30 leads đủ status.

**TDD cho rule quan trọng:** Viết test trước cho:
- Cron stale detection (24h, 3d Nóng)
- Duplicate phone warning
- RBAC boundaries (Sale không xem lead Sale khác, Admin CS1 không edit CS2)
- Notification dedup (không bắn 2 lần trong 24h)
- Purchase close transaction atomicity
- Phone normalization edge cases

### 7.6. Deployment

**Environments:** dev (local Miniflare) / staging (Cloudflare) / prod (Cloudflare)

**CI/CD (GitHub Actions):**
1. Lint + typecheck
2. Unit + integration test
3. Build FE (Vite) + Worker (esbuild)
4. Deploy staging
5. Playwright e2e on staging
6. Manual approval
7. `wrangler deploy` + `wrangler pages deploy` prod
8. Smoke test prod

**Rollback:** `wrangler rollback` cho Worker, `wrangler pages deployment rollback` cho Pages. D1 migrations **forward-only** — phải viết migration backward-compatible.

### 7.7. Performance & limits

**D1 (Free plan):**
- 5M reads/ngày, 100K writes/ngày — quá đủ
- Estimate: ~3600 lead/năm + activities 5x = 18K rows/năm → rất nhỏ

**Worker:**
- 10ms CPU free / 30s paid per request — khuyến nghị **paid plan $5/tháng** cho cron báo cáo yên tâm
- Bundle 1MB free / 10MB paid

**Caching:**
- Dashboard/reports: Cache API 5 phút, invalidate khi `lead.purchased`
- `lead_sources`, `vehicle_models`, `branches`: cache 1h (ít đổi)
- `/users/sales-with-load`: cache 30s

### 7.8. Data migration

**Script:** `scripts/import-sheet.ts` (Node.js, chạy local 1 lần)

Flow:
1. Đọc xlsx gốc (npm `xlsx`)
2. Parse sheet "DỮ LIỆU KHÁCH HÀNG" bỏ header
3. Với mỗi row: normalize phone → lookup sale by `display_name` → map status VN → enum → map source → upsert customer → insert lead → lookup vehicles → insert vehicle_interests
4. Log lỗi vào `report.csv` để human review
5. Support `--dry-run`

**Pre-import setup (trước khi chạy script):**
- Tạo 6 branches (CS1–CS6)
- Tạo users cho 13 sales (SuperAdmin tạo qua UI, password tạm, `must_change_password=1`)
- Seed 9 `lead_sources` + `vehicle_models`

### 7.9. Observability

- Cloudflare Worker Analytics (free) — request count, error rate, CPU time
- `console.log` structured JSON → `wrangler tail` để debug
- Weekly D1 backup: `wrangler d1 export` → lưu vào R2 bucket

### 7.10. Những kỹ thuật đã BỎ để đơn giản hoá

| Bỏ | Lý do |
|---|---|
| Bảng `sessions` revoke server-side | JWT stateless 7d đủ. Logout = xóa cookie |
| Silent refresh token | Hết hạn → login lại |
| Refresh token riêng | 1 JWT 7d đủ |
| Rate limit login D1 | 30-50 user nội bộ, nếu cần dùng Cloudflare WAF |
| 90-day password rotation | Không compliance, UX phiền |
| 30m idle auto-logout | UX phiền với Sale |
| Admin audit log riêng | `lead_activities` + console.log đủ |
| CSRF header `X-Requested-With` | SameSite=Strict đã chặn |
| GDPR soft delete 30d xóa cứng | Hệ nội bộ, không cần |
| Health check + UptimeRobot | CF Analytics đủ |
| Password 8+ ký tự phức tạp | 6+ đơn giản |
| Cloudflare Queues | `notification_log` self-retry đủ |
| Durable Objects realtime | Polling 30s đủ với 30-50 user |
| Microservices | Over-engineered |
| Sentry | Phase 2 nếu cần |

---

## 8. Open questions / Phase 2 backlog

- FB Ads API tự động import lead
- Zalo OA webhook tự động import
- Mass message Telegram/Zalo
- Commission calculator
- Upload ảnh HĐ/CMND lên R2 (Mức 3 invoice)
- AI gợi ý next action cho Sale
- Export báo cáo PDF
- Notification inbox trong app (không chỉ Telegram)
- 2FA cho SuperAdmin
- Multi-brand (nếu có thêm hãng xe khác)

---

## 9. Risks & Mitigations

| Risk | Mitigation |
|---|---|
| Sale không chịu dùng app, vẫn làm Sheet cũ | UX mobile-first + push Telegram mạnh, đào tạo tuần đầu, CEO kiểm tra bằng dashboard |
| Telegram Bot API down | `notification_log` retry 3 lần, sau đó `failed` — có page "Thông báo lỗi" cho admin review manual |
| Import sheet có dữ liệu bẩn | Dry-run mode + report.csv + force SuperAdmin review trước khi commit |
| D1 migration phá prod | Forward-only, mỗi migration phải backward-compatible, test trên staging trước, có backup R2 hàng tuần |
| Worker CPU timeout trong cron báo cáo | Paid plan 30s + batch query, limit 50 noti/tick |
| Ai đó reset password user khác để xem data | Audit log reset-password action, Admin chỉ reset được sale own CS |
| Marketing nhập sai SDT → trùng nhầm | Duplicate warning buộc confirm, UI hiện lịch sử lead cũ để nhận diện |
| JWT leak (XSS) | HttpOnly cookie + SameSite=Strict + React auto-escape |
| Cron bắn duplicate báo cáo 2 lần | `notification_log` kiểm `NOT EXISTS ... created_at > now - interval` |

---

## 10. Definition of Done cho MVP Phase 1

- [ ] 4 role login được, đổi mật khẩu lần đầu hoạt động
- [ ] Bind Telegram self-service hoạt động
- [ ] Marketing tạo lead mới (có duplicate warning) hoạt động
- [ ] Assign/reassign sale hoạt động
- [ ] Sale nhận DM Telegram khi được gán lead
- [ ] Sale update status, add note hoạt động
- [ ] Sale chốt xe (modal purchase) hoạt động
- [ ] Cron 15 phút check stale 24h + Nóng 3d hoạt động, bắn noti đúng
- [ ] Cron 8h sáng gửi daily report đúng group
- [ ] Cron thứ 2 gửi weekly report
- [ ] Dashboard 4 role đúng scope & số liệu
- [ ] Leaderboard hoạt động
- [ ] Page "Cần chăm sóc" hoạt động với đủ 5 tab
- [ ] Import sheet cũ thành công (≥95% row pass, phần còn lại có log lỗi rõ)
- [ ] E2E test 5 luồng chính green
- [ ] Deploy prod + smoke test pass
- [ ] Tài liệu hướng dẫn user cho 4 role (1 trang mỗi role)
- [ ] Tài liệu vận hành: cách reset password user, cách thêm user mới, cách xem log Telegram, cách rollback

---

## Phụ lục A — Status Vietnamese ↔ Enum mapping

| Enum | Tiếng Việt | Sheet cũ | Màu UI |
|---|---|---|---|
| `uncontacted` | Chưa tiếp nhận | Chưa tiếp nhận | Đỏ |
| `new` | Nhận thông tin | Nhận thông tin | Xanh nhạt |
| `no_answer` | Không gọi được | Không gọi được | Xám |
| `considering` | Cân nhắc thêm | Cân nhắc thêm | Cam |
| `visited` | Đến cửa hàng | Đến cửa hàng | Xanh biển |
| `closing` | Đang chốt | Đang chốt | Tím |
| `installment` | Trả góp | Trả góp | Tím nhạt |
| `deposit` | Cọc xe | Cọc xe | Tím đậm |
| `waiting_stock` | Đợi hàng về | Đợi hàng về | Vàng |
| `purchased` | Đã mua | Đã mua | Xanh lá |
| `lost` | Không mua | Không mua | Xám đậm |
| `stale` | Chưa cập nhật | Chưa cập nhật | Đỏ (computed) |

## Phụ lục B — Nguồn lead mapping

Giữ đúng nguồn của sheet cũ: FB Ads, Comment FB, Inbox FB, Zalo, Gọi đến, Website, Giới thiệu, TikTok, Sự kiện, + thêm: Khách cũ sửa chữa, Chuyển tháng trước.
