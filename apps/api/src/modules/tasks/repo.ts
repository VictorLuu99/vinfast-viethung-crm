import { and, eq, lt, gte, lte, isNull, desc, inArray, sql } from 'drizzle-orm';
import { tasks, users, branches, type TaskRow, type TaskInsert } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import type { TaskListFilter } from '@crm/shared';

export interface DueReminderRow {
  id: string;
  type: string;
  title: string;
  dueAt: number;
  assignedTo: string;
  telegramChatId: string | null;
  branchTopicId: number | null;
}

export function createTasksRepo(db: AppDb) {
  return {
    async listTasks(opts: {
      filter?: TaskListFilter;
      assignedTo?: string;
      branchId?: string;
      status?: string;
      type?: string;
      relatedLeadId?: string;
      relatedOrderId?: string;
    }): Promise<TaskRow[]> {
      const now = Date.now();
      const todayStart = Math.floor(now / 86_400_000) * 86_400_000;
      const todayEnd = todayStart + 86_400_000;

      const conditions: any[] = [];

      // RBAC scope conditions
      if (opts.assignedTo) conditions.push(eq(tasks.assignedTo, opts.assignedTo));
      if (opts.branchId) conditions.push(eq(tasks.branchId, opts.branchId));

      // Additional filters (secondary)
      if (opts.status) conditions.push(eq(tasks.status, opts.status));
      if (opts.type) conditions.push(eq(tasks.type, opts.type));
      if (opts.relatedLeadId) conditions.push(eq(tasks.relatedLeadId, opts.relatedLeadId));
      if (opts.relatedOrderId) conditions.push(eq(tasks.relatedOrderId, opts.relatedOrderId));

      // Filter chip logic
      switch (opts.filter) {
        case 'today':
          conditions.push(gte(tasks.dueAt, todayStart));
          conditions.push(lt(tasks.dueAt, todayEnd));
          break;
        case 'overdue':
          // status='overdue' OR (status='pending' AND dueAt < now)
          conditions.push(
            sql`(${tasks.status} = 'overdue' OR (${tasks.status} = 'pending' AND ${tasks.dueAt} < ${now}))`,
          );
          break;
        case 'upcoming':
          conditions.push(eq(tasks.status, 'pending'));
          conditions.push(gte(tasks.dueAt, todayEnd));
          break;
        // 'all' — no extra filter
      }

      return db.query.tasks.findMany({
        where: conditions.length ? and(...conditions) : undefined,
        orderBy: [desc(tasks.dueAt)],
        limit: 500,
      });
    },

    async getById(id: string): Promise<TaskRow | undefined> {
      return db.query.tasks.findFirst({ where: eq(tasks.id, id) });
    },

    async create(row: TaskInsert): Promise<TaskRow> {
      await db.insert(tasks).values(row);
      const created = await db.query.tasks.findFirst({ where: eq(tasks.id, row.id) });
      if (!created) throw new Error('Insert failed');
      return created;
    },

    async update(id: string, patch: Partial<TaskInsert>): Promise<void> {
      await db.update(tasks).set(patch).where(eq(tasks.id, id));
    },

    async delete(id: string): Promise<void> {
      await db.delete(tasks).where(eq(tasks.id, id));
    },

    /** Cron: mark pending tasks with dueAt < now as overdue. Returns count. */
    async markOverdueTasks(now: number): Promise<number> {
      const result = await db
        .update(tasks)
        .set({ status: 'overdue', updatedAt: now })
        .where(and(eq(tasks.status, 'pending'), lt(tasks.dueAt, now)));
      return (result as any)?.meta?.changes ?? (result as any)?.changes ?? 0;
    },

    /** Cron: select pending tasks due within 1h that haven't been notified. */
    async selectDueReminders(now: number): Promise<DueReminderRow[]> {
      const windowStart = now - 3_600_000; // dueAt - 3_600_000 <= now  →  dueAt <= now + 3_600_000
      // Condition: status='pending' AND dueAt - 3600000 <= now AND dueAt > now AND notifiedAt IS NULL
      // i.e. dueAt BETWEEN (now) and (now + 3600000)
      const rows = await db
        .select({
          id: tasks.id,
          type: tasks.type,
          title: tasks.title,
          dueAt: tasks.dueAt,
          assignedTo: tasks.assignedTo,
          telegramChatId: users.telegramChatId,
          branchTopicId: branches.telegramTopicId,
        })
        .from(tasks)
        .leftJoin(users, eq(tasks.assignedTo, users.id))
        .leftJoin(branches, eq(tasks.branchId, branches.id))
        .where(
          and(
            eq(tasks.status, 'pending'),
            gte(tasks.dueAt, now),
            lte(tasks.dueAt, now + 3_600_000),
            isNull(tasks.notifiedAt),
          ),
        )
        // Safety cap: each row enqueues 1 insert; keep the cron well under the Worker
        // subrequest limit. Unnotified rows spill to the next tick (notifiedAt stays null).
        .limit(200);
      return rows.map((r) => ({
        id: r.id,
        type: r.type,
        title: r.title,
        dueAt: r.dueAt,
        assignedTo: r.assignedTo,
        telegramChatId: r.telegramChatId ?? null,
        branchTopicId: r.branchTopicId ?? null,
      }));
    },

    /** Cron: mark tasks as notified. */
    async markNotified(ids: string[], now: number): Promise<void> {
      if (!ids.length) return;
      await db
        .update(tasks)
        .set({ notifiedAt: now })
        .where(inArray(tasks.id, ids));
    },
  };
}

export type TasksRepo = ReturnType<typeof createTasksRepo>;
