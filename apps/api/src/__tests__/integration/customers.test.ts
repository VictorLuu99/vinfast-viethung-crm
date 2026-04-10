import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../helpers/testApp.js';

describe('customers', () => {
  it('returns null for unknown phone', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/customers/by-phone?phone=0912345678',
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { customer: unknown };
    expect(body.customer).toBeNull();
  });

  it('returns existing customer with their leads history', async () => {
    const { app, env, seeds } = await setupTestApp();
    const res = await authedFetch(
      app,
      env,
      seeds.marketing.id,
      '/api/v1/customers/by-phone?phone=0985880986',
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { customer: { phone: string }; leads: unknown[] };
    expect(body.customer).toBeDefined();
    expect(body.customer.phone).toBe('+84985880986');
    expect(body.leads).toHaveLength(1);
  });

  it('normalizes different phone formats to the same lookup', async () => {
    const { app, env, seeds } = await setupTestApp();
    for (const phone of ['0985880986', '+84985880986', '84 985 880 986']) {
      const res = await authedFetch(
        app,
        env,
        seeds.marketing.id,
        `/api/v1/customers/by-phone?phone=${encodeURIComponent(phone)}`,
      );
      const body = (await res.json()) as { customer: { phone: string } | null };
      expect(body.customer?.phone).toBe('+84985880986');
    }
  });
});
