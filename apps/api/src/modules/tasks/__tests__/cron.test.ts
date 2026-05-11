import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { tasks, users, notificationLog } from '@crm/db';
import { eq } from 'drizzle-orm';
import { createTasksRepo } from '../repo.js';
import { createNotificationsRepo } from '../../notifications/repo.js';
import { markOverdueTasksService, enqueueTaskRemindersService } from '../service.js';

const API = '/api/v1';

async function createTask(app: any, env: any, userId: string, dueAt: number) {
  const res = await authedFetch(app, env, userId, `${API}/tasks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      type: 'call',
      title: 'Cron test task',
      dueAt,
    }),
  });
  const { task } = (await res.json()) as { task: any };
  return task;
}

describe('task cron', () => {
  it('markOverdueTasks only affects pending tasks with dueAt < now', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);
    const repo = createTasksRepo(db);
    const now = Date.now();

    // Create a task in the past (via API then manipulate dueAt)
    const futureTask = await createTask(app, env, seeds.saleCs1A.id, now + 86_400_000);
    const pastTask = await createTask(app, env, seeds.saleCs1A.id, now + 86_400_000);

    // Set pastTask dueAt to past
    await db.update(tasks).set({ dueAt: now - 3_600_000 }).where(eq(tasks.id, pastTask.id));

    const count = await markOverdueTasksService({ repo }, now);
    expect(count).toBeGreaterThanOrEqual(1);

    const afterPast = await db.query.tasks.findFirst({ where: eq(tasks.id, pastTask.id) });
    expect(afterPast?.status).toBe('overdue');

    const afterFuture = await db.query.tasks.findFirst({ where: eq(tasks.id, futureTask.id) });
    expect(afterFuture?.status).toBe('pending'); // unchanged
  });

  it('enqueueReminders inserts notification row and sets notifiedAt for users with telegramChatId', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);
    const repo = createTasksRepo(db);
    const notificationsRepo = createNotificationsRepo(db);
    const now = Date.now();

    // Give saleCs1A a telegram chat ID
    await db
      .update(users)
      .set({ telegramChatId: 'tg-chat-12345' })
      .where(eq(users.id, seeds.saleCs1A.id));

    // Create task due in 30 minutes (within 1h window)
    const dueAt = now + 30 * 60 * 1000;
    const task = await createTask(app, env, seeds.saleCs1A.id, dueAt);

    const count = await enqueueTaskRemindersService({ repo, notificationsRepo }, now);
    expect(count).toBeGreaterThanOrEqual(1);

    // Check notifiedAt set
    const afterTask = await db.query.tasks.findFirst({ where: eq(tasks.id, task.id) });
    expect(afterTask?.notifiedAt).toBeGreaterThan(0);

    // Check notification log row inserted
    const notif = await db.query.notificationLog.findFirst({
      where: eq(notificationLog.targetChatId, 'tg-chat-12345'),
    });
    expect(notif).toBeTruthy();
    expect(notif?.type).toBe('task_reminder');
  });

  it('enqueueReminders sets notifiedAt even for users without telegramChatId (no notification row)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);
    const repo = createTasksRepo(db);
    const notificationsRepo = createNotificationsRepo(db);
    const now = Date.now();

    // Ensure saleCs1A has no telegram (default in seed)
    // (Already null by default)

    // Create task due in 30 minutes
    const dueAt = now + 30 * 60 * 1000;
    const task = await createTask(app, env, seeds.saleCs1A.id, dueAt);

    const count = await enqueueTaskRemindersService({ repo, notificationsRepo }, now);
    expect(count).toBeGreaterThanOrEqual(1);

    // notifiedAt should still be set
    const afterTask = await db.query.tasks.findFirst({ where: eq(tasks.id, task.id) });
    expect(afterTask?.notifiedAt).toBeGreaterThan(0);

    // But no notification row for a null chatId target
    const logs = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.type, 'task_reminder'));
    // Should have 0 notification rows (no telegram chat)
    expect(logs.length).toBe(0);
  });

  it('already-notified tasks are skipped on second run', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);
    const repo = createTasksRepo(db);
    const notificationsRepo = createNotificationsRepo(db);
    const now = Date.now();

    await db
      .update(users)
      .set({ telegramChatId: 'tg-chat-99999' })
      .where(eq(users.id, seeds.saleCs1A.id));

    const dueAt = now + 30 * 60 * 1000;
    const task = await createTask(app, env, seeds.saleCs1A.id, dueAt);

    // First run
    const count1 = await enqueueTaskRemindersService({ repo, notificationsRepo }, now);
    expect(count1).toBeGreaterThanOrEqual(1);

    // Second run — should skip (notifiedAt is set)
    const count2 = await enqueueTaskRemindersService({ repo, notificationsRepo }, now);
    expect(count2).toBe(0);

    // Verify only 1 notification was created
    const logs = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.targetChatId, 'tg-chat-99999'));
    expect(logs.length).toBe(1);
  });
});
