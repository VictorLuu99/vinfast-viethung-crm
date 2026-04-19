import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { createLeadsRepo } from '../../modules/leads/repo.js';

describe('leadsRepo.listByStatusesForSale', () => {
  it('filters by sale + multiple statuses and returns joined rows', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createLeadsRepo(db);

    // Seed has one lead in 'considering' status assigned to saleCs1A — confirm shape.
    const result = await repo.listByStatusesForSale({
      saleId: seeds.saleCs1A.id,
      statuses: ['uncontacted', 'new', 'considering'],
      page: 1,
      pageSize: 5,
    });

    expect(result.total).toBeGreaterThanOrEqual(1);
    const r = result.rows[0]!;
    expect(r.lead).toBeDefined();
    expect(r.customer).toBeDefined();
    expect(r.lead.assignedSaleId).toBe(seeds.saleCs1A.id);
    expect(['uncontacted', 'new', 'considering']).toContain(r.lead.status);
    expect(r.customer.id).toBe(r.lead.customerId);
  });

  it('excludes leads whose status is not in the requested set', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createLeadsRepo(db);

    // Seeded lead is 'considering' — asking for 'uncontacted' should exclude it.
    const result = await repo.listByStatusesForSale({
      saleId: seeds.saleCs1A.id,
      statuses: ['uncontacted'],
      page: 1,
      pageSize: 10,
    });
    expect(result.total).toBe(0);
    expect(result.rows).toHaveLength(0);
  });

  it('sorts hot priority first, then warm, then cold', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createLeadsRepo(db);

    const { newId } = await import('@crm/shared/utils/ulid');
    const now = Date.now();
    const customerId = seeds.customerIds[0]!;
    const baseLead = {
      customerId,
      branchId: 'cs1',
      assignedSaleId: seeds.saleCs1A.id,
      sourceId: null,
      status: 'new',
      receivedAt: now,
      assignedAt: now,
      acceptedAt: now,
      lastStatusAt: now,
      saleNote: null,
      adminNote: null,
      closedAt: null,
      createdBy: seeds.saleCs1A.id,
      createdAt: now,
      updatedAt: now,
    };
    await repo.insertLead({ ...baseLead, id: newId(), priority: 'cold' });
    await repo.insertLead({ ...baseLead, id: newId(), priority: 'hot' });
    await repo.insertLead({ ...baseLead, id: newId(), priority: 'warm' });

    const result = await repo.listByStatusesForSale({
      saleId: seeds.saleCs1A.id,
      statuses: ['new'],
      page: 1,
      pageSize: 10,
    });

    expect(result.rows.length).toBeGreaterThanOrEqual(3);
    expect(result.rows[0]?.lead.priority).toBe('hot');
    // The first non-hot in our inserts should be warm before cold.
    const priorities = result.rows.map((r) => r.lead.priority);
    const firstHot = priorities.indexOf('hot');
    const firstWarm = priorities.indexOf('warm');
    const firstCold = priorities.indexOf('cold');
    expect(firstHot).toBeLessThan(firstWarm);
    expect(firstWarm).toBeLessThan(firstCold);
  });
});
