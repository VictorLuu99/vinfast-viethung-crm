import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { newId } from '@crm/shared/utils/ulid';
import { customers, leads } from '@crm/db';

describe('POST /api/v1/leads', () => {
  it('marketing creates a new lead with a brand-new phone', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912345678',
        fullName: 'Nguyễn Văn A',
        area: 'Phúc Yên',
        sourceId: 'fb_ads',
        vehicleModelIds: ['feliz-2025'],
        priority: 'hot',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      lead: { status: string; assignedSaleId: string; branchId: string };
      duplicateWarning: unknown;
    };
    // CRITICAL: status must always be 'uncontacted' at creation, even with assignment.
    expect(body.lead.status).toBe('uncontacted');
    expect(body.lead.assignedSaleId).toBe(seeds.saleCs1A.id);
    expect(body.lead.branchId).toBe('cs1');
    expect(body.duplicateWarning).toBeNull();
  });

  it('returns duplicateWarning when phone already exists', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0985880986', // seeded existing customer
        fullName: 'Nguyễn Huy Cường',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      duplicateWarning: { previousLeads: unknown[] } | null;
    };
    expect(body.duplicateWarning).not.toBeNull();
    expect(body.duplicateWarning!.previousLeads.length).toBe(1);
  });

  it('sale creates lead auto-assigned to self', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0900000000',
        fullName: 'Sale-created lead',
        sourceId: 'fb_ads',
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as { lead: { assignedSaleId: string; branchId: string } };
    expect(body.lead.assignedSaleId).toBe(seeds.saleCs1A.id);
    expect(body.lead.branchId).toBe('cs1');
  });

  it('rejects assignment to a non-sale user', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0911111111',
        fullName: 'Y',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.marketing.id,
      }),
    });
    expect(res.status).toBe(400);
  });

  it('rejects when admin/marketing creates lead without assignToSaleId', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912345670',
        fullName: 'X',
        sourceId: 'fb_ads',
        // no assignToSaleId
      }),
    });
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error: { message: string } };
    expect(body.error.message).toContain('Sale');
  });

  it('still allows merge-flow but requires assignToSaleId', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0985880986', // existing seeded customer
        fullName: 'Nguyễn Huy Cường',
        sourceId: 'fb_ads',
        mergeIntoCustomerId: seeds.customerIds[0],
        // no assignToSaleId — must still 400
      }),
    });
    expect(res.status).toBe(400);
  });

  it('normalizes phone so 0985..., 84985..., +84985... all match', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res1 = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0922333444',
        fullName: 'A',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const body1 = (await res1.json()) as { lead: { customerId: string } };

    // Second attempt with different format → should see duplicate warning
    const res2 = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '+84922333444',
        fullName: 'A',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const body2 = (await res2.json()) as { duplicateWarning: { customerId: string } | null };
    expect(body2.duplicateWarning).not.toBeNull();
    expect(body2.duplicateWarning!.customerId).toBe(body1.lead.customerId);
  });
});

describe('POST /api/v1/leads/:id/accept', () => {
  it('transitions uncontacted → new when assigned sale accepts', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912000000',
        fullName: 'Accept Test',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string; status: string } };
    expect(lead.status).toBe('uncontacted');

    const acceptRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${lead.id}/accept`,
      { method: 'POST' },
    );
    expect(acceptRes.status).toBe(200);

    const getRes = await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}`);
    const detail = (await getRes.json()) as {
      lead: { status: string; acceptedAt: number };
      activities: Array<{ type: string }>;
    };
    expect(detail.lead.status).toBe('new');
    expect(detail.lead.acceptedAt).toBeGreaterThan(0);
    const types = detail.activities.map((a) => a.type);
    expect(types).toContain('accepted');
  });

  it('rejects accept from a sale other than the assignee', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912000001',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string } };
    const res = await authedFetch(app, env, seeds.saleCs1B.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });
    expect(res.status).toBe(400);
  });

  it('rejects accept when lead already in status new', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0912000002',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string } };
    // first accept OK
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });
    // second should fail
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });
    expect(res.status).toBe(400);
  });
});

describe('leads RBAC and listing', () => {
  it('sale list returns only own leads', async () => {
    const { app, env, seeds } = await setupTestApp();
    // Create 2 leads, one for linh, one for phuong
    await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0931111111',
        fullName: 'For Linh',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0932222222',
        fullName: 'For Phuong',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1B.id,
      }),
    });

    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads');
    const body = (await res.json()) as {
      leads: Array<{ lead: { assignedSaleId: string } }>;
    };
    // Seeded 1 + 1 new for linh = 2; phuong's lead must not appear
    for (const item of body.leads) {
      expect(item.lead.assignedSaleId).toBe(seeds.saleCs1A.id);
    }
  });

  it('admin cs1 can read a cs2 lead but cannot change its status', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0941111111',
        fullName: 'CS2 lead',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs2A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string } };

    const getRes = await authedFetch(app, env, seeds.adminCs1.id, `/api/v1/leads/${lead.id}`);
    expect(getRes.status).toBe(200);

    const statusRes = await authedFetch(
      app,
      env,
      seeds.adminCs1.id,
      `/api/v1/leads/${lead.id}/status`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ status: 'visited' }),
      },
    );
    expect(statusRes.status).toBe(403);
  });

  it('marketing can change status (toàn quyền)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0951111111',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string } };
    // Sale must accept first
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });
    // Marketing changes status → 200
    const res = await authedFetch(app, env, seeds.marketing.id, `/api/v1/leads/${lead.id}/status`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: 'considering' }),
    });
    expect(res.status).toBe(200);
  });

  it('?unassigned=1 returns only leads with assignedSaleId IS NULL', async () => {
    const { app, env, seeds } = await setupTestApp();
    // Create one assigned lead via API
    await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0922000001',
        fullName: 'Assigned',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    // Insert a legacy unassigned lead directly via DB (bypasses the new guard).
    const db = createDb(env.DB);
    await db.insert(leads).values({
      id: newId(),
      customerId: seeds.customerIds[0]!,
      branchId: null,
      assignedSaleId: null,
      sourceId: 'fb_ads',
      status: 'uncontacted',
      priority: 'warm',
      receivedAt: Date.now(),
      assignedAt: null,
      acceptedAt: null,
      lastStatusAt: Date.now(),
      saleNote: null,
      adminNote: null,
      closedAt: null,
      createdBy: seeds.marketing.id,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });

    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads?unassigned=1');
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      leads: Array<{ lead: { assignedSaleId: string | null } }>;
    };
    expect(body.leads.length).toBeGreaterThan(0);
    for (const item of body.leads) {
      expect(item.lead.assignedSaleId).toBeNull();
    }
  });

  it('marketing can edit admin note', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0961111111',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string } };
    const res = await authedFetch(app, env, seeds.marketing.id, `/api/v1/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ adminNote: 'MKT lưu ý: KH khó' }),
    });
    expect(res.status).toBe(200);
  });
});

describe('POST /api/v1/leads/:id/close-purchase', () => {
  it('sale closes purchase — lead becomes purchased, customer marked, activity logged', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0971111111',
        fullName: 'Buyer',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string } };
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });

    const closeRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${lead.id}/close-purchase`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          vehicleModelId: 'feliz-2025',
          color: 'Xanh',
          salePrice: 32500000,
          paymentMethod: 'installment',
          invoiceNumber: 'HD-0001',
        }),
      },
    );
    expect(closeRes.status).toBe(200);
    const body = (await closeRes.json()) as {
      lead: { status: string; closedAt: number };
    };
    expect(body.lead.status).toBe('purchased');
    expect(body.lead.closedAt).toBeGreaterThan(0);

    // Customer should be marked
    const phoneRes = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/customers/by-phone?phone=0971111111',
    );
    const phoneBody = (await phoneRes.json()) as { customer: { hasPurchased: boolean } };
    expect(phoneBody.customer.hasPurchased).toBe(true);
  });

  it('rejects close-purchase by a different sale', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0981111111',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string } };
    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1B.id,
      `/api/v1/leads/${lead.id}/close-purchase`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          vehicleModelId: 'feliz-2025',
          color: 'Đỏ',
          salePrice: 32500000,
          paymentMethod: 'cash',
        }),
      },
    );
    expect(res.status).toBe(403);
  });

  it('rejects closing an already-purchased lead', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0991111111',
        fullName: 'X',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const { lead } = (await createRes.json()) as { lead: { id: string } };
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/accept`, {
      method: 'POST',
    });
    const payload = {
      vehicleModelId: 'feliz-2025',
      color: 'Đen',
      salePrice: 32500000,
      paymentMethod: 'cash' as const,
    };
    await authedFetch(app, env, seeds.saleCs1A.id, `/api/v1/leads/${lead.id}/close-purchase`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const res2 = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${lead.id}/close-purchase`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    expect(res2.status).toBe(409);
  });
});

describe('POST /api/v1/leads/bulk-import', () => {
  it('marketing imports multiple leads', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [
          {
            phone: '0801111111',
            fullName: 'Import 1',
            sourceId: 'fb_ads',
            priority: 'hot',
            assignToSaleId: seeds.saleCs1A.id,
          },
          { phone: '0802222222', fullName: 'Import 2', assignToSaleId: seeds.saleCs1A.id },
          { phone: '', fullName: 'No phone', assignToSaleId: seeds.saleCs1A.id }, // should be skipped
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.created).toBe(2);
    expect(body.skipped).toBe(1);
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0].error).toContain('SĐT');
  });

  it('skips duplicate phones within the same file with a row-level error', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [
          { phone: '0805555555', fullName: 'First', assignToSaleId: seeds.saleCs1A.id },
          // Same number in a different format — must normalize to the same phone.
          { phone: '+84805555555', fullName: 'Dup', assignToSaleId: seeds.saleCs1A.id },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.created).toBe(1);
    expect(body.skipped).toBe(1);
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0].row).toBe(2);
    expect(body.errors[0].error).toContain('trùng');
  });

  it('skips phones that already have a lead — re-importing the same file is safe', async () => {
    const { app, env, seeds } = await setupTestApp();
    const rows = [
      { phone: '0806666666', fullName: 'Re-import', assignToSaleId: seeds.saleCs1A.id },
    ];
    const first = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows }),
    });
    expect(((await first.json()) as any).created).toBe(1);

    const second = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ rows }),
    });
    expect(second.status).toBe(200);
    const body = (await second.json()) as any;
    expect(body.created).toBe(0);
    expect(body.skipped).toBe(1);
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0].error).toContain('trùng');
  });

  it('attaches a lead to an existing customer that has no leads yet', async () => {
    const { app, env, seeds } = await setupTestApp();
    const db = createDb(env.DB);
    const now = Date.now();
    await db.insert(customers).values({
      id: newId(),
      phone: '+84809999999',
      fullName: 'No-lead Customer',
      firstSeenAt: now,
      lastSeenAt: now,
      totalLeads: 0,
      hasPurchased: false,
      createdAt: now,
      updatedAt: now,
    });

    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [{ phone: '0809999999', fullName: 'Ignored', assignToSaleId: seeds.saleCs1A.id }],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.created).toBe(1);
    expect(body.skipped).toBe(0);

    const cust = await db.query.customers.findFirst({
      where: (c, { eq }) => eq(c.phone, '+84809999999'),
    });
    expect(cust!.totalLeads).toBe(1);
  });

  it('reports a nonexistent assignToSaleId as a row error instead of failing the request', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [
          { phone: '0807777777', fullName: 'Bad sale', assignToSaleId: 'nonexistent-user-id' },
          { phone: '0808888888', fullName: 'Good', assignToSaleId: seeds.saleCs1A.id },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.created).toBe(1);
    expect(body.skipped).toBe(1);
    expect(body.errors[0].row).toBe(1);
    expect(body.errors[0].error).toContain('Sale');
  });

  it('sale imports leads auto-assigned to self', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [{ phone: '0811111111', fullName: 'Sale Import 1' }],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as any;
    expect(body.created).toBe(1);

    // Verify the lead is assigned to the sale
    const listRes = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads');
    const listBody = (await listRes.json()) as any;
    const imported = listBody.leads.find((l: any) => l.customer.phone === '+84811111111');
    expect(imported).toBeDefined();
    expect(imported.lead.assignedSaleId).toBe(seeds.saleCs1A.id);
  });

  it('skips rows missing assignToSaleId with row-level error (admin caller)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.adminCs1.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [
          {
            phone: '0911000001',
            fullName: 'Row1',
            sourceId: 'fb_ads',
            assignToSaleId: seeds.saleCs1A.id,
          },
          { phone: '0911000002', fullName: 'Row2', sourceId: 'fb_ads' /* no sale */ },
          {
            phone: '0911000003',
            fullName: 'Row3',
            sourceId: 'fb_ads',
            assignToSaleId: seeds.saleCs1A.id,
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      created: number;
      skipped: number;
      errors: Array<{ row: number; error: string }>;
    };
    expect(body.created).toBe(2);
    expect(body.skipped).toBe(1);
    expect(body.errors).toHaveLength(1);
    expect(body.errors[0]!.row).toBe(2);
    expect(body.errors[0]!.error).toContain('Sale');
  });

  it('sale role bulk-import still works (auto-assigns to self)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [{ phone: '0911000010', fullName: 'X', sourceId: 'fb_ads' }],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { created: number };
    expect(body.created).toBe(1);
  });

  it('imports historical row with status, receivedAt, coordinator, vehicleNote and vehicle interest', async () => {
    const { app, env, seeds } = await setupTestApp();
    const receivedAt = Date.UTC(2026, 4, 10); // 10 May 2026
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [
          {
            phone: '0811223344',
            fullName: 'Historical Lead',
            sourceId: 'fb_ads',
            status: 'visited',
            receivedAt,
            coordinatorName: 'Ngân',
            vehicleNote: 'Trả góp',
            vehicleModelIds: ['feliz-2025'],
            assignToSaleId: seeds.saleCs1A.id,
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as { created: number };
    expect(body.created).toBe(1);

    const listRes = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads');
    const listBody = (await listRes.json()) as {
      leads: Array<{
        lead: { id: string; status: string; receivedAt: number };
        customer: { phone: string };
      }>;
    };
    const item = listBody.leads.find((l) => l.customer.phone === '+84811223344');
    expect(item).toBeDefined();
    expect(item!.lead.status).toBe('visited');
    expect(item!.lead.receivedAt).toBe(receivedAt);

    // Detail carries coordinator, vehicleNote, and vehicle interest.
    const detailRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${item!.lead.id}`,
    );
    const detail = (await detailRes.json()) as {
      lead: {
        coordinatorName: string | null;
        vehicleNote: string | null;
        acceptedAt: number | null;
      };
      vehicleModelIds: string[];
    };
    expect(detail.lead.coordinatorName).toBe('Ngân');
    expect(detail.lead.vehicleNote).toBe('Trả góp');
    expect(detail.lead.acceptedAt).toBe(receivedAt); // non-uncontacted → accepted
    expect(detail.vehicleModelIds).toContain('feliz-2025');
  });

  it('import with terminal status sets closedAt', async () => {
    const { app, env, seeds } = await setupTestApp();
    const receivedAt = Date.UTC(2026, 3, 1);
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [
          {
            phone: '0812345670',
            fullName: 'Bought',
            sourceId: 'fb_ads',
            status: 'purchased',
            receivedAt,
            assignToSaleId: seeds.saleCs1A.id,
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const listRes = await authedFetch(app, env, seeds.saleCs1A.id, '/api/v1/leads');
    const listBody = (await listRes.json()) as {
      leads: Array<{ lead: { id: string }; customer: { phone: string } }>;
    };
    const item = listBody.leads.find((l) => l.customer.phone === '+84812345670')!;
    const detailRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${item.lead.id}`,
    );
    const detail = (await detailRes.json()) as {
      lead: { status: string; closedAt: number | null };
    };
    expect(detail.lead.status).toBe('purchased');
    expect(detail.lead.closedAt).toBe(receivedAt);

    // Customer flag must stay consistent with the purchased status, even without price data.
    const phoneRes = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/customers/by-phone?phone=0812345670',
    );
    const phoneBody = (await phoneRes.json()) as { customer: { hasPurchased: boolean } };
    expect(phoneBody.customer.hasPurchased).toBe(true);
  });

  it('skips rows whose receivedAt is in the future', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads/bulk-import', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        rows: [
          {
            phone: '0812345671',
            fullName: 'Future Date',
            receivedAt: Date.now() + 86400000, // tomorrow — flipped day/month in the sheet
            assignToSaleId: seeds.saleCs1A.id,
          },
          {
            phone: '0812345672',
            fullName: 'Valid Date',
            receivedAt: Date.now() - 86400000,
            assignToSaleId: seeds.saleCs1A.id,
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      created: number;
      skipped: number;
      errors: Array<{ phone: string; error: string }>;
    };
    expect(body.created).toBe(1);
    expect(body.skipped).toBe(1);
    expect(body.errors[0]!.error).toContain('tương lai');
  });
});

describe('POST /api/v1/leads — extended fields', () => {
  it('creates a lead with historical status/receivedAt and new fields', async () => {
    const { app, env, seeds } = await setupTestApp();
    const receivedAt = Date.UTC(2026, 5, 1);
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0813000001',
        fullName: 'Extended Create',
        sourceId: 'fb_ads',
        status: 'considering',
        receivedAt,
        coordinatorName: 'Dương',
        vehicleNote: 'Xe học sinh',
        saleNote: 'KH đang cân nhắc',
        vehicleModelIds: ['feliz-2025'],
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    expect(res.status).toBe(201);
    const body = (await res.json()) as {
      lead: { id: string; status: string; receivedAt: number; acceptedAt: number | null };
    };
    expect(body.lead.status).toBe('considering');
    expect(body.lead.receivedAt).toBe(receivedAt);
    expect(body.lead.acceptedAt).toBe(receivedAt);

    const detailRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `/api/v1/leads/${body.lead.id}`,
    );
    const detail = (await detailRes.json()) as {
      lead: { coordinatorName: string | null; vehicleNote: string | null; saleNote: string | null };
      vehicleModelIds: string[];
    };
    expect(detail.lead.coordinatorName).toBe('Dương');
    expect(detail.lead.vehicleNote).toBe('Xe học sinh');
    expect(detail.lead.saleNote).toBe('KH đang cân nhắc');
    expect(detail.vehicleModelIds).toContain('feliz-2025');
  });

  it('defaults to uncontacted/now when status & receivedAt omitted (back-compat)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const before = Date.now();
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone: '0813000002',
        fullName: 'Default Create',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
      }),
    });
    const body = (await res.json()) as {
      lead: {
        status: string;
        receivedAt: number;
        acceptedAt: number | null;
        closedAt: number | null;
      };
    };
    expect(body.lead.status).toBe('uncontacted');
    expect(body.lead.receivedAt).toBeGreaterThanOrEqual(before);
    expect(body.lead.acceptedAt).toBeNull();
    expect(body.lead.closedAt).toBeNull();
  });
});

describe('Lead MKT phụ trách, ca & lịch sử cập nhật', () => {
  async function createLead(
    app: Awaited<ReturnType<typeof setupTestApp>>['app'],
    env: Awaited<ReturnType<typeof setupTestApp>>['env'],
    seeds: Awaited<ReturnType<typeof setupTestApp>>['seeds'],
    extra: Record<string, unknown> = {},
    phone = '0934000001',
  ) {
    const res = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        phone,
        fullName: 'MKT Test',
        sourceId: 'fb_ads',
        assignToSaleId: seeds.saleCs1A.id,
        ...extra,
      }),
    });
    return res;
  }

  it('creates a lead with assignedMktId and defaults shift to day', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await createLead(app, env, seeds, { assignedMktId: seeds.marketing.id });
    expect(res.status).toBe(201);
    const { lead } = (await res.json()) as { lead: { assignedMktId: string; shift: string } };
    expect(lead.assignedMktId).toBe(seeds.marketing.id);
    expect(lead.shift).toBe('day');
  });

  it('stores shift=night when provided', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await createLead(app, env, seeds, { shift: 'night' });
    const { lead } = (await res.json()) as { lead: { shift: string } };
    expect(lead.shift).toBe('night');
  });

  it('rejects assignedMktId that is not an active marketing user', async () => {
    const { app, env, seeds } = await setupTestApp();
    // saleCs1A is a sale, not marketing → 400
    const res = await createLead(app, env, seeds, { assignedMktId: seeds.saleCs1A.id });
    expect(res.status).toBe(400);
  });

  it('PATCH updates assignedMktId & shift and logs each change to activity history', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await createLead(app, env, seeds);
    const { lead } = (await createRes.json()) as { lead: { id: string } };

    const patchRes = await authedFetch(app, env, seeds.marketing.id, `/api/v1/leads/${lead.id}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        assignedMktId: seeds.marketing.id,
        shift: 'night',
        adminNote: 'MKT note',
      }),
    });
    expect(patchRes.status).toBe(200);

    const detailRes = await authedFetch(app, env, seeds.marketing.id, `/api/v1/leads/${lead.id}`, {
      method: 'GET',
    });
    const detail = (await detailRes.json()) as {
      lead: { assignedMktId: string; shift: string; adminNote: string };
      activities: Array<{ type: string }>;
    };
    expect(detail.lead.assignedMktId).toBe(seeds.marketing.id);
    expect(detail.lead.shift).toBe('night');
    expect(detail.lead.adminNote).toBe('MKT note');
    const types = detail.activities.map((a) => a.type);
    expect(types).toContain('mkt_assigned');
    expect(types).toContain('shift_changed');
    expect(types).toContain('info_updated');
  });

  it('filters leads by shift and by mktId', async () => {
    const { app, env, seeds } = await setupTestApp();
    await createLead(
      app,
      env,
      seeds,
      { shift: 'night', assignedMktId: seeds.marketing.id },
      '0934000010',
    );
    await createLead(app, env, seeds, { shift: 'day' }, '0934000011');

    const nightRes = await authedFetch(app, env, seeds.marketing.id, '/api/v1/leads?shift=night', {
      method: 'GET',
    });
    const night = (await nightRes.json()) as { leads: Array<{ lead: { shift: string } }> };
    expect(night.leads.length).toBeGreaterThan(0);
    expect(night.leads.every((r) => r.lead.shift === 'night')).toBe(true);

    const mktRes = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      `/api/v1/leads?mktId=${seeds.marketing.id}`,
      { method: 'GET' },
    );
    const mkt = (await mktRes.json()) as { leads: Array<{ lead: { assignedMktId: string } }> };
    expect(mkt.leads.length).toBeGreaterThan(0);
    expect(mkt.leads.every((r) => r.lead.assignedMktId === seeds.marketing.id)).toBe(true);
  });

  it('marketing can close-purchase (toàn quyền)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const createRes = await createLead(app, env, seeds, {}, '0934000020');
    const { lead } = (await createRes.json()) as { lead: { id: string } };

    const res = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      `/api/v1/leads/${lead.id}/close-purchase`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          vehicleModelId: 'feliz-2025',
          color: 'Đỏ',
          salePrice: 25000000,
          paymentMethod: 'cash',
        }),
      },
    );
    expect(res.status).toBe(200);
    const { lead: closed } = (await res.json()) as { lead: { status: string } };
    expect(closed.status).toBe('purchased');
  });
});
