# C1 — Hoạt động / Task

## Summary

Bảng `tasks` (Hoạt động) — sale tự tạo hoặc admin gán cho sale các công việc có dueAt. Không có recurrence. Notification 1h trước dueAt qua hệ thống `notification_log` hiện có (in-app + Telegram). Cron 5-min mark overdue + dispatch reminders. FE: TasksPage với filter today/overdue/upcoming.

## Scope

**In:**
- `tasks` table với type/status/dueAt/assignedTo + nullable references đến lead/order/customer.
- API CRUD + done + cancel.
- Cron: 1) mark `pending` task có `dueAt < now` thành `overdue`; 2) enqueue 1h-before reminder cho `pending` task có `dueAt - 1h ≤ now AND notifiedAt IS NULL`.
- FE: TasksPage với filter chips (today/overdue/upcoming/all + by type), table, dialog tạo/sửa, action buttons (Hoàn tất, Huỷ).
- Sidebar entry "Hoạt động".

**Out:**
- Recurrence/repeat tasks.
- Subtasks/checklists.
- Comments/audit trail per task.
- Calendar view — chỉ table view.

## Schema

Migration `0011_c1_tasks.sql`:

```sql
CREATE TABLE tasks (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,                          -- 'call' | 'test_drive' | 'delivery' | 'follow_up' | 'other'
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending',      -- 'pending' | 'done' | 'overdue' | 'cancelled'
  due_at INTEGER NOT NULL,
  assigned_to TEXT NOT NULL REFERENCES users(id),
  related_lead_id TEXT REFERENCES leads(id),
  related_order_id TEXT REFERENCES orders(id),
  related_customer_id TEXT REFERENCES customers(id),
  branch_id TEXT REFERENCES branches(id),       -- snapshot from assignee, used for RBAC scope
  notified_at INTEGER,                         -- when 1h reminder was enqueued
  done_at INTEGER,
  cancelled_at INTEGER,
  created_by TEXT NOT NULL REFERENCES users(id),
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_task_assignee_status ON tasks(assigned_to, status, due_at);
CREATE INDEX idx_task_branch_status ON tasks(branch_id, status);
CREATE INDEX idx_task_due_pending ON tasks(status, due_at);             -- cron sweep
CREATE INDEX idx_task_lead ON tasks(related_lead_id);
CREATE INDEX idx_task_order ON tasks(related_order_id);
```

Status transitions:
- `pending → done` (action: complete).
- `pending → cancelled` (action: cancel).
- `pending → overdue` (auto by cron when dueAt passed).
- `overdue → done`, `overdue → cancelled` (sale có thể đóng overdue task).
- terminal: `done`, `cancelled`. Không bao giờ về `pending`.

## API

| Method | Path | Auth | Mô tả |
|---|---|---|---|
| `GET` | `/api/v1/tasks` | any | List. Query: `?filter=today|overdue|upcoming|all&assignedTo=&status=&type=&relatedLeadId=&relatedOrderId=&branchId=`. RBAC scope: sale → assignedTo=me; admin → own branch; super_admin/marketing → all. `filter=today` = dueAt giữa today 00:00 và 23:59 local server time (UTC+7 cho VN; tạm dùng UTC để đơn giản, accept bias). `overdue` = status='overdue' OR (status='pending' AND dueAt<now). `upcoming` = status='pending' AND dueAt>now+today_end. |
| `GET` | `/api/v1/tasks/:id` | any | Detail. |
| `POST` | `/api/v1/tasks` | any | Body `{ type, title, description?, dueAt, assignedTo?, relatedLeadId?, relatedOrderId?, relatedCustomerId? }`. Sale chỉ assign cho self (assignedTo=actor.id default; không cho assign user khác). Admin có thể assign cho bất kỳ user trong branch. branchId snapshot từ assignee.branchId. |
| `PATCH` | `/api/v1/tasks/:id` | creator + admin | Update title/description/dueAt/type/relatedXxx. Chỉ khi status pending/overdue. Sale chỉ sửa task own. |
| `POST` | `/api/v1/tasks/:id/done` | assignee + admin | pending|overdue → done. Set doneAt. |
| `POST` | `/api/v1/tasks/:id/cancel` | creator + admin | pending|overdue → cancelled. Set cancelledAt. |
| `DELETE` | `/api/v1/tasks/:id` | creator + admin | Hard-delete only when status='pending' (no notification sent yet). |

## Notification + cron

In `apps/api/src/scheduled.ts`, in `*/5 * * * *` branch (sau dispatchPendingNotifications):

```ts
// 1. Mark overdue
await markOverdueTasks(db, Date.now());

// 2. Enqueue 1h reminders
await enqueueTaskReminders(db, env);
```

`markOverdueTasks(db, now)`:
- UPDATE tasks SET status='overdue', updatedAt=now WHERE status='pending' AND dueAt < now.
- Returns count.

`enqueueTaskReminders(db, env)`:
- SELECT tasks t JOIN users u ON t.assignedTo=u.id WHERE t.status='pending' AND t.dueAt - 3_600_000 ≤ now AND t.dueAt > now AND t.notifiedAt IS NULL.
- For each: insert notification_log row (type='task_reminder', payload=JSON{title,type,dueAt}, targetChatId=u.telegramChatId or skip if null, targetUserId=u.id). Then UPDATE tasks SET notifiedAt=now.
- Skip if user has no telegramChatId (in-app push enough). Still set notifiedAt to avoid retry loops.

## Hook into B2 (delivered)

Khi order status → `delivered` (B2), KHÔNG auto-tạo task ở B2. Để sau (D2 hoặc nâng cấp). Spec ghi "out".

Khi customer C2 maintenance scheduledAt: tự tạo task type='other' assignedTo=lead.assignedSaleId — nhưng đó là logic của C2, sẽ implement ở C2 module gọi vào `createTaskService`.

## Frontend

`TasksPage` (route `/tasks`):
- Filter chips ở top: "Hôm nay" (filter=today) | "Quá hạn" (overdue) | "Sắp tới" (upcoming) | "Tất cả" (all). Default `today`.
- Filter row: type select, status select, assignee select (admin+ only).
- Table columns: title, type badge, dueAt (relative + absolute), assignee, related (lead/order link), status badge, actions.
- Status colors: pending=blue, done=emerald, overdue=red, cancelled=gray.
- Action buttons:
  - `pending`/`overdue`: "Hoàn tất", "Sửa", "Huỷ", "Xoá" (xoá chỉ pending).
  - terminal: "Xem".
- Create dialog: title, type select, description textarea, dueAt (datetime-local), assignedTo (admin+ shows dropdown of branch users; sale: hidden, auto-self), relatedLeadId (autocomplete optional), relatedOrderId (autocomplete optional).
- Edit dialog: same fields.

Sidebar: thêm "Hoạt động" group `main`, icon `CheckSquare` (lucide), all roles.

Optional: home dashboard widget — "Task hôm nay" listing top 5. (Để C3 làm.)

## Testing

- crud.test.ts: create (sale auto-self, admin can assign), list with filters (today/overdue/upcoming), RBAC.
- transitions.test.ts: done, cancel, hard-delete only pending; invalid transitions reject.
- cron.test.ts: markOverdueTasks chỉ ảnh hưởng pending có dueAt<now; enqueueTaskReminders chèn notification + set notifiedAt; không enqueue nếu user không có telegramChatId nhưng vẫn set notifiedAt.

## Risks

- Timezone: server UTC, KH ở VN UTC+7. "Hôm nay" filter có thể lệch 7h. Chấp nhận v1.
- Cron mark overdue có thể chạy trước reminder cùng tick → reminder không enqueue cho task vừa overdue. Order: enqueueTaskReminders TRƯỚC markOverdue (để task gần due nhưng chưa overdue vẫn nhận reminder). Service viết theo thứ tự đó.
- Spam notification: nếu cron lệch và tick tới 2 lần trong 1 phút → dùng `notifiedAt IS NULL` đảm bảo idempotent.
