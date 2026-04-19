import { describe, it, expect, vi } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { createReportsRepo } from '../../modules/reports/repo.js';
import { createLeadsRepo } from '../../modules/leads/repo.js';
import { customers, users } from '@crm/db';
import { newId } from '@crm/shared/utils/ulid';
import { DAY_MS } from '../../lib/time.js';
import type { LeadInsert } from '@crm/db';

vi.mock('@crm/telegram/client', () => ({
  sendTelegramMessage: vi.fn(async () => ({ ok: true })),
}));

// Fixed reference month: March 2026
const YEAR = 2026;
const MONTH = 3; // March
const MONTH_START = new Date(YEAR, MONTH - 1, 1).getTime();
const MONTH_END = new Date(YEAR, MONTH, 1).getTime();
const MID_MONTH = new Date(YEAR, MONTH - 1, 15, 12).getTime();
const PRIOR_MONTH = new Date(YEAR, MONTH - 2, 15, 12).getTime(); // February 2026

async function createCustomer(
  db: ReturnType<typeof createDb>,
  phone: string,
): Promise<string> {
  const id = newId();
  await db.insert(customers).values({
    id,
    phone,
    fullName: 'Test KH',
    area: null,
    notes: null,
    firstSeenAt: MID_MONTH,
    lastSeenAt: MID_MONTH,
    totalLeads: 1,
    hasPurchased: false,
    createdAt: MID_MONTH,
    updatedAt: MID_MONTH,
  });
  return id;
}

async function insertLead(
  leadsRepo: ReturnType<typeof createLeadsRepo>,
  customerId: string,
  overrides: Partial<LeadInsert> & { saleId: string; createdBy: string; branchId?: string | null },
) {
  const { saleId, createdBy, branchId = 'cs1', ...rest } = overrides;
  const lead: LeadInsert = {
    id: newId(),
    customerId,
    branchId: branchId ?? null,
    assignedSaleId: saleId,
    sourceId: null,
    status: 'new',
    priority: 'warm',
    receivedAt: MID_MONTH,
    assignedAt: MID_MONTH,
    acceptedAt: MID_MONTH,
    lastStatusAt: MID_MONTH,
    saleNote: null,
    adminNote: null,
    closedAt: null,
    createdBy,
    createdAt: MID_MONTH,
    updatedAt: MID_MONTH,
    ...rest,
  };
  await leadsRepo.insertLead(lead);
  return lead.id;
}

describe('reportsRepo.getSaleMonthlyStats', () => {
  it('returns all zeros for a sale with no activity', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);

    // Use saleCs1B who has no seeded leads
    const stats = await repo.getSaleMonthlyStats(seeds.saleCs1B.id, YEAR, MONTH);

    expect(stats.saleId).toBe(seeds.saleCs1B.id);
    expect(stats.year).toBe(YEAR);
    expect(stats.month).toBe(MONTH);
    expect(stats.accepted).toBe(0);
    expect(stats.purchased).toBe(0);
    expect(stats.assigned).toBe(0);
    expect(stats.closeRate).toBe(0);
    expect(stats.hotInProgress).toBe(0);
    expect(stats.stale24h).toBe(0);
  });

  it('computes closeRate = 30 when 10 assigned and 3 purchased in month', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);
    const leadsRepo = createLeadsRepo(db);

    const saleId = seeds.saleCs1B.id;
    const mkt = seeds.marketing.id;

    // Insert 10 leads assigned this month, 3 of which are purchased
    for (let i = 0; i < 7; i++) {
      const cid = await createCustomer(db, `+849011100${String(i).padStart(2, '0')}`);
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status: 'new',
        assignedAt: MID_MONTH,
        acceptedAt: MID_MONTH,
      });
    }
    for (let i = 0; i < 3; i++) {
      const cid = await createCustomer(db, `+849011200${String(i).padStart(2, '0')}`);
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status: 'purchased',
        assignedAt: MID_MONTH,
        acceptedAt: MID_MONTH,
        closedAt: MID_MONTH,
      });
    }

    const stats = await repo.getSaleMonthlyStats(saleId, YEAR, MONTH);
    expect(stats.assigned).toBe(10);
    expect(stats.purchased).toBe(3);
    expect(stats.accepted).toBe(10);
    expect(stats.closeRate).toBe(30);
  });

  it('month boundary: leads in prior month are not counted', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);
    const leadsRepo = createLeadsRepo(db);

    const saleId = seeds.saleCs1B.id;
    const mkt = seeds.marketing.id;

    // Prior-month: 5 assigned, 2 purchased — should NOT count
    for (let i = 0; i < 5; i++) {
      const cid = await createCustomer(db, `+849022100${String(i).padStart(2, '0')}`);
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status: i < 2 ? 'purchased' : 'new',
        receivedAt: PRIOR_MONTH,
        assignedAt: PRIOR_MONTH,
        acceptedAt: PRIOR_MONTH,
        closedAt: i < 2 ? PRIOR_MONTH : null,
        lastStatusAt: PRIOR_MONTH,
        createdAt: PRIOR_MONTH,
        updatedAt: PRIOR_MONTH,
      });
    }

    // This month: 2 assigned
    for (let i = 0; i < 2; i++) {
      const cid = await createCustomer(db, `+849022200${String(i).padStart(2, '0')}`);
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status: 'new',
        assignedAt: MID_MONTH,
        acceptedAt: MID_MONTH,
      });
    }

    const stats = await repo.getSaleMonthlyStats(saleId, YEAR, MONTH);
    expect(stats.assigned).toBe(2);
    expect(stats.purchased).toBe(0);
    expect(stats.accepted).toBe(2);

    // Just-before-month-start should also be excluded
    const cid = await createCustomer(db, '+8490222099');
    await insertLead(leadsRepo, cid, {
      saleId,
      createdBy: mkt,
      status: 'new',
      assignedAt: MONTH_START - 1,
      acceptedAt: MONTH_START - 1,
      lastStatusAt: MONTH_START - 1,
    });
    const stats2 = await repo.getSaleMonthlyStats(saleId, YEAR, MONTH);
    expect(stats2.assigned).toBe(2);

    // Exactly monthEnd should also be excluded (half-open interval)
    const cid2 = await createCustomer(db, '+8490222199');
    await insertLead(leadsRepo, cid2, {
      saleId,
      createdBy: mkt,
      status: 'new',
      assignedAt: MONTH_END,
      acceptedAt: MONTH_END,
      lastStatusAt: MONTH_END,
    });
    const stats3 = await repo.getSaleMonthlyStats(saleId, YEAR, MONTH);
    expect(stats3.assigned).toBe(2);
  });

  it('hotInProgress excludes terminal (purchased + lost) leads; snapshot is not month-scoped', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);
    const leadsRepo = createLeadsRepo(db);

    const saleId = seeds.saleCs1B.id;
    const mkt = seeds.marketing.id;

    // 3 hot in-progress (current), 1 hot purchased, 1 hot lost — expect count = 3
    for (const status of ['new', 'considering', 'closing']) {
      const cid = await createCustomer(db, `+84903${status}${Math.random().toFixed(3)}`);
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status,
        priority: 'hot',
      });
    }
    const cidP = await createCustomer(db, '+849039990001');
    await insertLead(leadsRepo, cidP, {
      saleId,
      createdBy: mkt,
      status: 'purchased',
      priority: 'hot',
      closedAt: MID_MONTH,
    });
    const cidL = await createCustomer(db, '+849039990002');
    await insertLead(leadsRepo, cidL, {
      saleId,
      createdBy: mkt,
      status: 'lost',
      priority: 'hot',
      closedAt: MID_MONTH,
    });

    // Also add one hot lead assigned in a PRIOR month — should still count (snapshot not month-scoped).
    const cidPrior = await createCustomer(db, '+849039990003');
    await insertLead(leadsRepo, cidPrior, {
      saleId,
      createdBy: mkt,
      status: 'considering',
      priority: 'hot',
      receivedAt: PRIOR_MONTH,
      assignedAt: PRIOR_MONTH,
      acceptedAt: PRIOR_MONTH,
      lastStatusAt: PRIOR_MONTH,
      createdAt: PRIOR_MONTH,
      updatedAt: PRIOR_MONTH,
    });

    const stats = await repo.getSaleMonthlyStats(saleId, YEAR, MONTH);
    expect(stats.hotInProgress).toBe(4);
  });

  it('stale24h counts non-terminal leads with lastStatusAt > 24h ago (snapshot)', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);
    const leadsRepo = createLeadsRepo(db);

    const saleId = seeds.saleCs1B.id;
    const mkt = seeds.marketing.id;
    const now = Date.now();

    // 2 stale (lastStatusAt 2 days ago), status 'new'
    for (let i = 0; i < 2; i++) {
      const cid = await createCustomer(db, `+84904000${i}`);
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status: 'new',
        lastStatusAt: now - 2 * DAY_MS,
      });
    }
    // 1 fresh (lastStatusAt 1h ago), should NOT count
    {
      const cid = await createCustomer(db, '+849041111');
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status: 'new',
        lastStatusAt: now - 60 * 60 * 1000,
      });
    }
    // 1 stale but purchased — should NOT count
    {
      const cid = await createCustomer(db, '+849042222');
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status: 'purchased',
        lastStatusAt: now - 5 * DAY_MS,
        closedAt: now - 5 * DAY_MS,
      });
    }
    // 1 stale but lost — should NOT count
    {
      const cid = await createCustomer(db, '+849043333');
      await insertLead(leadsRepo, cid, {
        saleId,
        createdBy: mkt,
        status: 'lost',
        lastStatusAt: now - 5 * DAY_MS,
        closedAt: now - 5 * DAY_MS,
      });
    }

    const stats = await repo.getSaleMonthlyStats(saleId, YEAR, MONTH);
    expect(stats.stale24h).toBe(2);
  });
});

describe('reportsRepo.getBranchLeaderboard', () => {
  it('returns active sales only, sorted by purchased DESC', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);
    const leadsRepo = createLeadsRepo(db);

    const sale1 = seeds.saleCs1A.id; // will get 1 purchased
    const sale2 = seeds.saleCs1B.id; // will get 3 purchased
    const mkt = seeds.marketing.id;

    // Sale 1: 1 purchased + 4 assigned (assigned=5, purchased=1 → closeRate 20)
    for (let i = 0; i < 4; i++) {
      const cid = await createCustomer(db, `+84905110${i}`);
      await insertLead(leadsRepo, cid, {
        saleId: sale1,
        createdBy: mkt,
        status: 'new',
        assignedAt: MID_MONTH,
        acceptedAt: MID_MONTH,
      });
    }
    const cidS1P = await createCustomer(db, '+849051199');
    await insertLead(leadsRepo, cidS1P, {
      saleId: sale1,
      createdBy: mkt,
      status: 'purchased',
      assignedAt: MID_MONTH,
      acceptedAt: MID_MONTH,
      closedAt: MID_MONTH,
    });

    // Sale 2: 3 purchased + 2 assigned (assigned=5, purchased=3 → closeRate 60)
    for (let i = 0; i < 2; i++) {
      const cid = await createCustomer(db, `+84905220${i}`);
      await insertLead(leadsRepo, cid, {
        saleId: sale2,
        createdBy: mkt,
        status: 'new',
        assignedAt: MID_MONTH,
        acceptedAt: MID_MONTH,
      });
    }
    for (let i = 0; i < 3; i++) {
      const cid = await createCustomer(db, `+84905222${i}`);
      await insertLead(leadsRepo, cid, {
        saleId: sale2,
        createdBy: mkt,
        status: 'purchased',
        assignedAt: MID_MONTH,
        acceptedAt: MID_MONTH,
        closedAt: MID_MONTH,
      });
    }

    const rows = await repo.getBranchLeaderboard('cs1', YEAR, MONTH);

    // Only cs1 sales. saleCs2A not included.
    const saleIds = rows.map((r) => r.saleId);
    expect(saleIds).not.toContain(seeds.saleCs2A.id);

    // Sorted: sale2 (3 purchased) before sale1 (1 purchased)
    expect(rows[0]?.saleId).toBe(sale2);
    expect(rows[0]?.purchased).toBe(3);
    expect(rows[0]?.assigned).toBe(5);
    expect(rows[0]?.closeRate).toBe(60);

    expect(rows[1]?.saleId).toBe(sale1);
    expect(rows[1]?.purchased).toBe(1);
    expect(rows[1]?.assigned).toBe(5);
    expect(rows[1]?.closeRate).toBe(20);
  });

  it('tie on purchased breaks ties by closeRate DESC', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);
    const leadsRepo = createLeadsRepo(db);

    // Add a third sale to cs1 for the tie test
    const sale3Id = newId();
    await db.insert(users).values({
      id: sale3Id,
      username: 'extra.cs1',
      passwordHash: 'x',
      mustChangePassword: false,
      fullName: 'Extra CS1',
      displayName: 'Extra CS1',
      role: 'sale',
      branchId: 'cs1',
      active: true,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const sale1 = seeds.saleCs1A.id;
    const sale2 = seeds.saleCs1B.id;
    const mkt = seeds.marketing.id;

    // All three have 2 purchased, but different assigned counts → different closeRates.
    // sale1: 2 purchased / 10 assigned → 20
    // sale2: 2 purchased / 4 assigned → 50
    // sale3: 2 purchased / 2 assigned → 100

    const setup = async (saleId: string, assignedOnly: number) => {
      for (let i = 0; i < assignedOnly; i++) {
        const cid = await createCustomer(db, `+849${Math.random().toString().slice(2, 12)}`);
        await insertLead(leadsRepo, cid, {
          saleId,
          createdBy: mkt,
          status: 'new',
          assignedAt: MID_MONTH,
          acceptedAt: MID_MONTH,
        });
      }
      for (let i = 0; i < 2; i++) {
        const cid = await createCustomer(db, `+849${Math.random().toString().slice(2, 12)}`);
        await insertLead(leadsRepo, cid, {
          saleId,
          createdBy: mkt,
          status: 'purchased',
          assignedAt: MID_MONTH,
          acceptedAt: MID_MONTH,
          closedAt: MID_MONTH,
        });
      }
    };

    await setup(sale1, 8); // 2+8 = 10 assigned, 2 purchased
    await setup(sale2, 2); // 2+2 = 4 assigned, 2 purchased
    await setup(sale3Id, 0); // 0+2 = 2 assigned, 2 purchased

    const rows = await repo.getBranchLeaderboard('cs1', YEAR, MONTH);

    // All three have same purchased, ordered by closeRate DESC: sale3 (100), sale2 (50), sale1 (20)
    const top3 = rows.slice(0, 3);
    expect(top3.map((r) => r.saleId)).toEqual([sale3Id, sale2, sale1]);
    expect(top3.map((r) => r.closeRate)).toEqual([100, 50, 20]);
  });

  it('excludes sales with zero activity (no assigned AND no purchased in month)', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);
    const leadsRepo = createLeadsRepo(db);

    // Only saleCs1A gets activity; saleCs1B has none.
    const cid = await createCustomer(db, '+849070000001');
    await insertLead(leadsRepo, cid, {
      saleId: seeds.saleCs1A.id,
      createdBy: seeds.marketing.id,
      status: 'new',
      assignedAt: MID_MONTH,
      acceptedAt: MID_MONTH,
    });

    const rows = await repo.getBranchLeaderboard('cs1', YEAR, MONTH);
    const ids = rows.map((r) => r.saleId);
    expect(ids).toContain(seeds.saleCs1A.id);
    expect(ids).not.toContain(seeds.saleCs1B.id);
  });

  it('returns empty array when branch has no active sales', async () => {
    const { env } = await setupTestApp();
    const db = createDb(env.DB);
    const repo = createReportsRepo(db);

    const rows = await repo.getBranchLeaderboard('nonexistent-branch', YEAR, MONTH);
    expect(rows).toEqual([]);
  });
});
