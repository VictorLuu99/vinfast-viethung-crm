import type { Context, MiddlewareHandler } from 'hono';
import { getCookie } from 'hono/cookie';
import { verifyJwt } from '../lib/jwt.js';
import { UnauthorizedError } from '../lib/errors.js';
import type { CloudflareBindings, RequestContext, AuthedUser } from '../env.js';
import { createDb } from '../lib/db.js';
import { users } from '@crm/db';
import { eq } from 'drizzle-orm';

export const AUTH_COOKIE = 'auth';

export const requireAuth: MiddlewareHandler<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}> = async (c, next) => {
  const token = getCookie(c, AUTH_COOKIE);
  if (!token) throw new UnauthorizedError('Missing auth cookie');

  let payload: Awaited<ReturnType<typeof verifyJwt>>;
  try {
    payload = await verifyJwt(token, c.env.JWT_SECRET);
  } catch (e) {
    throw new UnauthorizedError(e instanceof Error ? e.message : 'Invalid token');
  }

  const db = createDb(c.env.DB);
  const row = await db.query.users.findFirst({ where: eq(users.id, payload.sub) });
  if (!row || !row.active) throw new UnauthorizedError('User inactive or missing');

  const authed: AuthedUser = {
    id: row.id,
    username: row.username,
    role: row.role as AuthedUser['role'],
    branchId: row.branchId,
    mustChangePassword: row.mustChangePassword,
  };
  c.set('user', authed);

  await next();
};

export function getUser(c: Context<{ Variables: RequestContext }>): AuthedUser {
  const user = c.get('user');
  if (!user) throw new UnauthorizedError();
  return user;
}
