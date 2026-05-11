# C2 — Khách hàng mở rộng

## Summary

Mở rộng `customers` table (dob, address, email, segment) + 2 bảng phụ: `customer_documents` (chỉ link URL, không upload) và `customer_maintenance` (lịch bảo dưỡng). Cron 5-min: maintenance entries tới hạn (scheduledAt - 1d ≤ now AND not completed AND no task generated yet) → tự tạo task C1 type='other' assignedTo=lead.assignedSaleId. Trang KH detail mới với tabs (Tổng quan / Lead / Đơn hàng / Tài liệu / Bảo dưỡng).

## Scope

**In:**
- ALTER `customers` add columns: `dob INTEGER NULL` (epoch ms), `address TEXT NULL`, `email TEXT NULL`, `segment TEXT NOT NULL DEFAULT 'normal'`.
- New `customer_documents`: id, customerId, type ('cmnd'|'contract'|'other'), url, note, createdBy, createdAt.
- New `customer_maintenance`: id, customerId, scheduledAt, km, notes, completedAt, completedBy, taskGeneratedAt, createdBy, createdAt.
- API: customers list/get/patch + documents CRUD + maintenance CRUD + complete maintenance.
- Cron auto-task generation for due maintenance.
- FE: CustomersListPage (mới — list/search) + CustomerDetailPage (mới với tabs).
- Sidebar entry "Khách hàng".

**Out:**
- File upload thật (chỉ store URL).
- Email verification.
- Segment auto-promotion (manual chỉ).
- KYC validation.

## Schema

Migration `0012_c2_customers_extended.sql`:

```sql
-- 1. Extend customers
ALTER TABLE customers ADD COLUMN dob INTEGER;
ALTER TABLE customers ADD COLUMN address TEXT;
ALTER TABLE customers ADD COLUMN email TEXT;
ALTER TABLE customers ADD COLUMN segment TEXT NOT NULL DEFAULT 'normal';

-- 2. customer_documents
CREATE TABLE customer_documents (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  type TEXT NOT NULL,                   -- 'cmnd' | 'contract' | 'other'
  url TEXT NOT NULL,
  note TEXT,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_doc_customer ON customer_documents(customer_id, created_at);

-- 3. customer_maintenance
CREATE TABLE customer_maintenance (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  scheduled_at INTEGER NOT NULL,
  km INTEGER,
  notes TEXT,
  completed_at INTEGER,
  completed_by TEXT REFERENCES users(id),
  task_generated_at INTEGER,             -- when cron created task; null until generated
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_maint_customer ON customer_maintenance(customer_id, scheduled_at);
CREATE INDEX idx_maint_due ON customer_maintenance(completed_at, task_generated_at, scheduled_at);
```

Segment enum: `'normal' | 'vip'`. Validate ở Zod.

## API

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/customers` | any | List with `?q=&segment=&hasPurchased=&branchId=`. Sale: chỉ thấy KH có lead assignedSaleId=me (join leads). Admin: branch own. Super_admin/marketing: all. |
| `GET` | `/api/v1/customers/:id` | any (with access) | Detail: customer + leads[] + orders[] + documents[] + maintenance[]. |
| `PATCH` | `/api/v1/customers/:id` | sale (own) + admin/super_admin | Update fullName, area, dob, address, email, segment, notes. |
| `GET` | `/api/v1/customers/by-phone` | any | (existing) |
| `GET` | `/api/v1/customers/:id/documents` | any | List documents. |
| `POST` | `/api/v1/customers/:id/documents` | sale + admin/super_admin | Body `{ type, url, note? }`. |
| `DELETE` | `/api/v1/customers/:id/documents/:docId` | creator + admin/super_admin | Hard-delete. |
| `GET` | `/api/v1/customers/:id/maintenance` | any | List maintenance entries. |
| `POST` | `/api/v1/customers/:id/maintenance` | sale + admin/super_admin | Body `{ scheduledAt, km?, notes? }`. |
| `PATCH` | `/api/v1/customers/:id/maintenance/:mId` | creator + admin/super_admin | Update scheduledAt/km/notes (only if not completed). |
| `POST` | `/api/v1/customers/:id/maintenance/:mId/complete` | sale + admin/super_admin | Mark completedAt, completedBy. |
| `DELETE` | `/api/v1/customers/:id/maintenance/:mId` | creator + admin/super_admin | Hard-delete (only if not completed). |

RBAC for sub-resources:
- View: same scope as parent customer.
- Mutate: sale chỉ với KH có lead own; admin với KH branch own.

## Cron — auto-task generation cho maintenance

In `*/5 * * * *` cron branch, sau task reminders, gọi `generateMaintenanceTasksService(deps, env, now)`:

```sql
SELECT m.id, m.customer_id, m.scheduled_at, m.notes,
       l.assigned_sale_id, l.branch_id, c.full_name, c.phone
FROM customer_maintenance m
JOIN customers c ON c.id = m.customer_id
JOIN leads l ON l.customer_id = c.id
WHERE m.completed_at IS NULL
  AND m.task_generated_at IS NULL
  AND m.scheduled_at - 86_400_000 <= ?         -- 1 day before due
  AND l.assigned_sale_id IS NOT NULL
GROUP BY m.id  -- 1 task per maintenance, even if customer has multiple leads
LIMIT 100;
```

Pick FIRST lead per customer (most recent). Then for each row:
- Insert `tasks` row: type='other', title=`Bảo dưỡng định kỳ - ${c.fullName}`, description=`KM: ${km ?? 'n/a'}, ghi chú: ${notes ?? '-'}`, dueAt=`m.scheduled_at`, assignedTo=`l.assigned_sale_id`, branchId=`l.branch_id`, relatedCustomerId=`m.customer_id`, status='pending', createdBy=system user (use first super_admin or env-configured `SYSTEM_USER_ID`).
- UPDATE customer_maintenance SET task_generated_at=now WHERE id=m.id.

System user fallback: query first super_admin user. Cache result in module-level lazy var per cron tick.

## Frontend

`CustomersListPage` (route `/customers`):
- Filter row: search by name/phone/email, segment select, hasPurchased toggle, branch (admin+).
- Table columns: tên, phone, segment badge, area, totalLeads, hasPurchased, lastSeenAt, actions (Xem chi tiết).

`CustomerDetailPage` (route `/customers/:id`):
- Header: tên, phone, segment badge, edit button.
- Tabs:
  1. **Tổng quan**: form view/edit fullName, dob, address, email, segment, area, notes.
  2. **Lead**: list leads → link to /leads.
  3. **Đơn hàng**: list orders → link to /orders.
  4. **Tài liệu**: list documents (type/url-link/note/createdAt) + button "Thêm tài liệu" (dialog: type select, url input, note textarea).
  5. **Bảo dưỡng**: list maintenance entries (scheduledAt, km, completedAt status), button "Thêm lịch bảo dưỡng", action "Hoàn tất" cho pending.

Sidebar: thêm "Khách hàng" group `main` icon `Users`. (Nếu đã có thì update destination từ list cũ; chưa thì tạo mới.) All roles.

## Testing

- customers-extended.test.ts: PATCH cập nhật segment/dob/email; RBAC (sale own only via lead).
- documents.test.ts: CRUD documents; cascade delete khi customer deleted (verify FK).
- maintenance.test.ts: CRUD maintenance; complete sets completedAt; update only when not completed.
- maintenance-cron.test.ts: cron tạo task chỉ cho maintenance due trong 1d và chưa generated; idempotent (chạy 2 lần → 1 task); skip nếu lead không có assignedSale.

## Risks

- Customer không có lead nào → cron skip (vì JOIN inner). Ghi chú trong spec rằng KH phải có ít nhất 1 lead có assignedSale để được auto-task.
- Multiple lead per customer → chọn 1 lead đầu (deterministic by created_at). Fine cho v1.
- ALTER TABLE trên D1 — supported. Default value `'normal'` áp cho rows existing OK.
- Cron query có thể chậm khi nhiều rows — index `idx_maint_due` cover.
