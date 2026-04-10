import { describe, it, expect } from 'vitest';
import { signJwt, verifyJwt } from '../../lib/jwt.js';

const SECRET = 'test-secret-0123456789';

describe('jwt', () => {
  it('signs and verifies a valid token', async () => {
    const token = await signJwt({ sub: 'user-1', role: 'sale' }, SECRET, 60);
    const payload = await verifyJwt(token, SECRET);
    expect(payload.sub).toBe('user-1');
    expect(payload.role).toBe('sale');
  });

  it('rejects a token signed with a different secret', async () => {
    const token = await signJwt({ sub: 'user-1' }, SECRET, 60);
    await expect(verifyJwt(token, 'other-secret')).rejects.toThrow('Invalid signature');
  });

  it('rejects an expired token', async () => {
    const token = await signJwt({ sub: 'user-1' }, SECRET, -10);
    await expect(verifyJwt(token, SECRET)).rejects.toThrow('Token expired');
  });

  it('rejects a malformed token', async () => {
    await expect(verifyJwt('not.a.jwt', SECRET)).rejects.toThrow();
  });
});
