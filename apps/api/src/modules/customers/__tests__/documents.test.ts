import { describe, it, expect } from 'vitest';
import { setupTestApp, authedFetch } from '../../../__tests__/helpers/testApp.js';

const API = '/api/v1';

describe('customer-documents', () => {
  it('creates a document and lists it', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;

    // Create doc
    const createRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/documents`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          type: 'cmnd',
          url: 'https://example.com/doc.jpg',
          note: 'CMND mặt trước',
        }),
      },
    );
    expect(createRes.status).toBe(201);
    const { document } = (await createRes.json()) as { document: any };
    expect(document.type).toBe('cmnd');
    expect(document.url).toBe('https://example.com/doc.jpg');
    expect(document.createdBy).toBe(seeds.saleCs1A.id);

    // List docs
    const listRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/documents`,
    );
    expect(listRes.status).toBe(200);
    const { documents } = (await listRes.json()) as { documents: any[] };
    expect(documents.length).toBe(1);
    expect(documents[0].id).toBe(document.id);
  });

  it('deletes a document (creator can delete their own)', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;

    // Create doc as saleCs1A
    const createRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/documents`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'other', url: 'https://example.com/other.pdf' }),
      },
    );
    const { document } = (await createRes.json()) as { document: any };

    // saleCs1A (creator) can delete
    const delRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/documents/${document.id}`,
      { method: 'DELETE' },
    );
    expect(delRes.status).toBe(200);

    // Verify gone
    const listRes = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/documents`,
    );
    const { documents } = (await listRes.json()) as { documents: any[] };
    expect(documents.find((d: any) => d.id === document.id)).toBeUndefined();
  });

  it('rejects invalid doc type', async () => {
    const { app, env, seeds } = await setupTestApp();
    const customerId = seeds.customerIds[0]!;

    const res = await authedFetch(
      app,
      env,
      seeds.saleCs1A.id,
      `${API}/customers/${customerId}/documents`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ type: 'passport', url: 'https://example.com/doc.jpg' }),
      },
    );
    expect(res.status).toBe(400);
  });
});
