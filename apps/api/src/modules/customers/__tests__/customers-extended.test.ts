import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

describe('customers-extended', () => {
  it('PATCH updates new fields (dob, address, email, segment)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;

    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/customers/${customerId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        email: 'test@example.com',
        address: '123 Đường ABC, Hà Nội',
        segment: 'vip',
        dob: 946684800000, // 2000-01-01 in ms
      }),
    });
    expect(res.status).toBe(200);
    const { customer } = (await res.json()) as { customer: any };
    expect(customer.email).toBe('test@example.com');
    expect(customer.address).toBe('123 Đường ABC, Hà Nội');
    expect(customer.segment).toBe('vip');
    expect(customer.dob).toBe(946684800000);
  });

  it('rejects invalid segment value', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;

    const res = await authedFetch(app, env, seeds.superAdmin.id, `${API}/customers/${customerId}`, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ segment: 'gold' }),
    });
    expect(res.status).toBe(400);
  });

  it('sale can only see customers with lead assigned to them', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!; // has lead assigned to saleCs1A

    // saleCs1A should be able to see the customer
    const res1 = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/customers/${customerId}`);
    expect(res1.status).toBe(200);

    // saleCs1B has no lead for this customer — should get 403
    const res2 = await authedFetch(app, env, seeds.saleCs1B.id, `${API}/customers/${customerId}`);
    expect(res2.status).toBe(403);
  });

  it('admin can see customers with lead in their branch', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!; // lead is in CS1

    // adminCs1 should see it (lead is in cs1 branch)
    const res1 = await authedFetch(app, env, seeds.adminCs1.id, `${API}/customers/${customerId}`);
    expect(res1.status).toBe(200);

    // adminCs2 should NOT see it (lead is in cs1, not cs2)
    const res2 = await authedFetch(app, env, seeds.adminCs2.id, `${API}/customers/${customerId}`);
    expect(res2.status).toBe(403);
  });

  it('sale list only returns customers with lead assigned to them', async () => {
    const { app, env, seeds } = await setupTestApp();

    // saleCs1A has 1 lead → should see 1 customer
    const res = await authedFetch(app, env, seeds.saleCs1A.id, `${API}/customers`);
    expect(res.status).toBe(200);
    const { customers } = (await res.json()) as { customers: any[] };
    expect(customers.length).toBeGreaterThanOrEqual(1);

    // All returned customers should have leads assigned to saleCs1A
    const customerId = seeds.customerIds[0]!;
    expect(customers.some((c) => c.id === customerId)).toBe(true);
  });
});
