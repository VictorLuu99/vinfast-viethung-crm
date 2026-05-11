import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';
import { createDb } from '../../../lib/db.js';
import { customerMaintenance, tasks, leads } from '@crm/db';
import { eq } from 'drizzle-orm';
import { createCustomersRepo } from '../repo.js';
import { createTasksRepo } from '../../tasks/repo.js';
import { generateMaintenanceTasksService } from '../service.js';

const API = '/api/v1';

async function createMaintenance(
  app: any,
  env: any,
  userId: string,
  customerId: string,
  scheduledAt: number,
  km?: number,
) {
  const res = await authedFetch(app, env, userId, `${API}/customers/${customerId}/maintenance`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ scheduledAt, km }),
  });
  const { maintenance } = (await res.json()) as { maintenance: any };
  return maintenance;
}

describe('maintenance-cron', () => {
  it('generates task for due maintenance with assigned sale (system user is super_admin)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);
    const customersRepo = createCustomersRepo(db);
    const tasksRepo = createTasksRepo(db);
    const customerId = seeds.customerIds[0]!;
    const now = Date.now();

    // Create maintenance scheduled 12 hours from now (within 1d threshold)
    const scheduledAt = now + 12 * 3_600_000;
    const maint = await createMaintenance(
      app,
      env,
      seeds.saleCs1A.id,
      customerId,
      scheduledAt,
      5000,
    );

    // Run cron
    const count = await generateMaintenanceTasksService({ customersRepo, tasksRepo, db }, now);
    expect(count).toBeGreaterThanOrEqual(1);

    // Verify task_generated_at set
    const updatedMaint = await db.query.customerMaintenance.findFirst({
      where: eq(customerMaintenance.id, maint.id),
    });
    expect(updatedMaint?.taskGeneratedAt).toBeTruthy();

    // Verify task was created and assigned to saleCs1A
    const allTasks = await db
      .select()
      .from(tasks)
      .where(eq(tasks.relatedCustomerId, customerId));
    const createdTask = allTasks.find((t) => t.type === 'other');
    expect(createdTask).toBeTruthy();
    expect(createdTask?.assignedTo).toBe(seeds.saleCs1A.id);
    // System user (createdBy) should be super_admin
    expect(createdTask?.createdBy).toBe(seeds.superAdmin.id);
  });

  it('second run is idempotent (no new task created)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);
    const customersRepo = createCustomersRepo(db);
    const tasksRepo = createTasksRepo(db);
    const customerId = seeds.customerIds[0]!;
    const now = Date.now();

    // Create maintenance due within 1d
    const scheduledAt = now + 6 * 3_600_000;
    await createMaintenance(app, env, seeds.saleCs1A.id, customerId, scheduledAt);

    // First run
    const count1 = await generateMaintenanceTasksService({ customersRepo, tasksRepo, db }, now);
    expect(count1).toBeGreaterThanOrEqual(1);

    // Second run — should be 0 (taskGeneratedAt is set)
    const count2 = await generateMaintenanceTasksService({ customersRepo, tasksRepo, db }, now);
    expect(count2).toBe(0);
  });

  it('skips maintenance when lead has no assignedSale', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB as any);
    const customersRepo = createCustomersRepo(db);
    const tasksRepo = createTasksRepo(db);
    const customerId = seeds.customerIds[0]!;
    const now = Date.now();

    // Unassign lead from sale
    await db
      .update(leads)
      .set({ assignedSaleId: null })
      .where(eq(leads.customerId, customerId));

    // Create maintenance due within 1d
    const scheduledAt = now + 6 * 3_600_000;
    await createMaintenance(app, env, seeds.superAdmin.id, customerId, scheduledAt);

    // Run cron — should skip (no assignedSale on lead)
    const count = await generateMaintenanceTasksService({ customersRepo, tasksRepo, db }, now);
    expect(count).toBe(0);

    // Verify task_generated_at is still null
    const allMaint = await db
      .select()
      .from(customerMaintenance)
      .where(eq(customerMaintenance.customerId, customerId));
    expect(allMaint.every((m) => m.taskGeneratedAt === null)).toBe(true);
  });
});
