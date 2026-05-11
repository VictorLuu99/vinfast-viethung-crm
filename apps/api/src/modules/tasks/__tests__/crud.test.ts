import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { tasks } from '@crm/db';
import { eq } from 'drizzle-orm';

const API = '/api/v1';

const FUTURE_DUE = Date.now() + 86_400_000 * 7; // 7 days from now

async function createTask(app: any, env: any, userId: string, body: object) {
  return authedFetch(app, env, userId, `${API}/tasks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

describe('tasks crud', () => {
  it('sale creates task — auto-assigned to self', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await createTask(app, env, seeds.saleCs1A.id, {
      type: 'call',
      title: 'Gọi điện tư vấn',
      dueAt: FUTURE_DUE,
    });
    expect(res.status).toBe(201);
    const { task } = (await res.json()) as { task: any };
    expect(task.assignedTo).toBe(seeds.saleCs1A.id);
    expect(task.branchId).toBe('cs1');
    expect(task.status).toBe('pending');
    expect(task.type).toBe('call');
  });

  it('sale cannot assign task to another user — forced to self', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await createTask(app, env, seeds.saleCs1A.id, {
      type: 'follow_up',
      title: 'Test assign override',
      dueAt: FUTURE_DUE,
      assignedTo: seeds.saleCs1B.id, // attempt to assign to another user
    });
    expect(res.status).toBe(201);
    const { task } = (await res.json()) as { task: any };
    // Force-assigned to actor (sale ignores assignedTo)
    expect(task.assignedTo).toBe(seeds.saleCs1A.id);
  });

  it('admin can assign task to user in same branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await createTask(app, env, seeds.adminCs1.id, {
      type: 'test_drive',
      title: 'Admin assigns to linh',
      dueAt: FUTURE_DUE,
      assignedTo: seeds.saleCs1A.id,
    });
    expect(res.status).toBe(201);
    const { task } = (await res.json()) as { task: any };
    expect(task.assignedTo).toBe(seeds.saleCs1A.id);
    expect(task.branchId).toBe('cs1');
  });

  it('admin cannot assign task to user in different branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await createTask(app, env, seeds.adminCs1.id, {
      type: 'delivery',
      title: 'Cross-branch attempt',
      dueAt: FUTURE_DUE,
      assignedTo: seeds.saleCs2A.id, // cs2 user, admin is cs1
    });
    expect(res.status).toBe(400);
  });

  it('list with filter=today returns only tasks due today', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);
    const todayStart = Math.floor(Date.now() / 86_400_000) * 86_400_000;
    const todayMid = todayStart + 43_200_000;

    // Create a task due today
    const res1 = await createTask(app, env, seeds.saleCs1A.id, {
      type: 'call',
      title: 'Task due today',
      dueAt: FUTURE_DUE,
    });
    const { task: t1 } = (await res1.json()) as { task: any };
    // Manually set dueAt to today
    await db.update(tasks).set({ dueAt: todayMid }).where(eq(tasks.id, t1.id));

    // Create a task due in 7 days (not today)
    await createTask(app, env, seeds.saleCs1A.id, {
      type: 'follow_up',
      title: 'Task due next week',
      dueAt: FUTURE_DUE,
    });

    const listRes = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks?filter=today`);
    const { tasks: taskList } = (await listRes.json()) as { tasks: any[] };
    const ids = taskList.map((t) => t.id);
    expect(ids).toContain(t1.id);
    // Task due in 7 days should NOT be in today list
    const tomorrowTaskIn = taskList.filter((t) => t.dueAt >= todayStart + 86_400_000);
    expect(tomorrowTaskIn.length).toBe(0);
  });

  it('list with filter=overdue returns overdue tasks', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);

    const res1 = await createTask(app, env, seeds.saleCs1A.id, {
      type: 'call',
      title: 'To be overdue',
      dueAt: FUTURE_DUE,
    });
    const { task: t1 } = (await res1.json()) as { task: any };
    // Force past dueAt
    const pastDue = Date.now() - 3_600_000;
    await db.update(tasks).set({ dueAt: pastDue }).where(eq(tasks.id, t1.id));

    const listRes = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks?filter=overdue`);
    const { tasks: taskList } = (await listRes.json()) as { tasks: any[] };
    const found = taskList.find((t) => t.id === t1.id);
    expect(found).toBeTruthy();
  });

  it('list with filter=upcoming returns pending tasks after today', async () => {
    const { app, env, seeds } = await setupTestApp();

    const res1 = await createTask(app, env, seeds.saleCs1A.id, {
      type: 'follow_up',
      title: 'Upcoming task',
      dueAt: FUTURE_DUE,
    });
    const { task: t1 } = (await res1.json()) as { task: any };

    const listRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/tasks?filter=upcoming`,
    );
    const { tasks: taskList } = (await listRes.json()) as { tasks: any[] };
    const found = taskList.find((t) => t.id === t1.id);
    expect(found).toBeTruthy();
  });

  it('sale cannot see tasks created by/assigned to other sales', async () => {
    const { app, env, seeds } = await setupTestApp();

    // saleCs1A creates a task (auto-assigned to self)
    const res1 = await createTask(app, env, seeds.saleCs1A.id, {
      type: 'call',
      title: 'Secret task',
      dueAt: FUTURE_DUE,
    });
    const { task: t1 } = (await res1.json()) as { task: any };

    // saleCs1B tries to view it
    const viewRes = await authedFetch(app, env, seeds.saleCs1B.id, `${API}/tasks/${t1.id}`);
    expect(viewRes.status).toBe(403);
  });

  it('admin sees all tasks in own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    await createTask(app, env, seeds.saleCs1A.id, {
      type: 'call',
      title: 'Task in cs1',
      dueAt: FUTURE_DUE,
    });

    const listRes = await authedFetch(app, env, seeds.adminCs1.id, `${API}/tasks?filter=all`);
    const { tasks: taskList } = (await listRes.json()) as { tasks: any[] };
    expect(taskList.length).toBeGreaterThanOrEqual(1);
  });

  it('marketing can read tasks (read-only)', async () => {
    const { app, env, seeds } = await setupTestApp();
    // Create via admin
    const res1 = await createTask(app, env, seeds.adminCs1.id, {
      type: 'call',
      title: 'Task for mkt view',
      dueAt: FUTURE_DUE,
      assignedTo: seeds.saleCs1A.id,
    });
    expect(res1.status).toBe(201);

    // Marketing views list
    const listRes = await authedFetch(app, env, seeds.marketing.id, `${API}/tasks?filter=all`);
    expect(listRes.status).toBe(200);

    // Marketing cannot create
    const createRes = await createTask(app, env, seeds.marketing.id, {
      type: 'call',
      title: 'Marketing create attempt',
      dueAt: FUTURE_DUE,
    });
    expect(createRes.status).toBe(403);
  });
});
