import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';
const FUTURE_DUE = Date.now() + 86_400_000 * 7;

async function makeTask(app: any, env: any, userId: string, title = 'Test task') {
  const res = await authedFetch(app, env, userId, `${API}/tasks`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ type: 'call', title, dueAt: FUTURE_DUE }),
  });
  const { task } = (await res.json()) as { task: any };
  return task;
}

describe('task transitions', () => {
  it('pending → done sets doneAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const task = await makeTask(app, env, seeds.saleCs1A.id, 'Done test');

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks/${task.id}/done`, {
      method: 'POST',
    });
    expect(res.status).toBe(200);
    const { task: updated } = (await res.json()) as { task: any };
    expect(updated.status).toBe('done');
    expect(updated.doneAt).toBeGreaterThan(0);
  });

  it('pending → cancelled sets cancelledAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const task = await makeTask(app, env, seeds.saleCs1A.id, 'Cancel test');

    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/tasks/${task.id}/cancel`,
      { method: 'POST' },
    );
    expect(res.status).toBe(200);
    const { task: updated } = (await res.json()) as { task: any };
    expect(updated.status).toBe('cancelled');
    expect(updated.cancelledAt).toBeGreaterThan(0);
  });

  it('done is terminal — cannot re-complete', async () => {
    const { app, env, seeds } = await setupTestApp();
    const task = await makeTask(app, env, seeds.saleCs1A.id, 'Terminal test');

    // First complete
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks/${task.id}/done`, {
      method: 'POST',
    });

    // Try again — should fail
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks/${task.id}/done`, {
      method: 'POST',
    });
    expect(res.status).toBe(400);
  });

  it('non-assignee sale cannot complete another sale task', async () => {
    const { app, env, seeds } = await setupTestApp();
    // saleCs1A creates task (assigned to self)
    const task = await makeTask(app, env, seeds.saleCs1A.id, 'Private task');

    // saleCs1B tries to complete it
    const res = await authedFetch(app, env, seeds.saleCs1B.id, `${API}/tasks/${task.id}/done`, {
      method: 'POST',
    });
    expect(res.status).toBe(403);
  });

  it('admin can complete task in own branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const task = await makeTask(app, env, seeds.saleCs1A.id, 'Admin complete test');

    // adminCs1 is in cs1, same branch as saleCs1A
    const res = await authedFetch(app, env, seeds.adminCs1.id, `${API}/tasks/${task.id}/done`, {
      method: 'POST',
    });
    expect(res.status).toBe(200);
  });

  it('delete only allowed for pending tasks', async () => {
    const { app, env, seeds } = await setupTestApp();
    const task = await makeTask(app, env, seeds.saleCs1A.id, 'Delete test');

    // Cancel it first
    await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks/${task.id}/cancel`, {
      method: 'POST',
    });

    // Try to delete cancelled — should fail
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks/${task.id}`, {
      method: 'DELETE',
    });
    expect(res.status).toBe(400);
  });

  it('delete pending task succeeds', async () => {
    const { app, env, seeds } = await setupTestApp();
    const task = await makeTask(app, env, seeds.saleCs1A.id, 'Delete pending test');

    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks/${task.id}`, {
      method: 'DELETE',
    });
    expect(res.status).toBe(200);

    // Verify it's gone
    const getRes = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/tasks/${task.id}`);
    expect(getRes.status).toBe(404);
  });
});
