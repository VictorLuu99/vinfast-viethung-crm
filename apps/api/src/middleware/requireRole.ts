import type { MiddlewareHandler } from 'hono';
import { ForbiddenError, UnauthorizedError } from '../lib/errors.js';
import type { CloudflareBindings, RequestContext, AuthedUser } from '../env.js';

type Role = AuthedUser['role'];

export function requireRole(
  ...allowed: Role[]
): MiddlewareHandler<{ Bindings: CloudflareBindings; Variables: RequestContext }> {
  return async (c, next) => {
    const user = c.get('user');
    if (!user) throw new UnauthorizedError();
    if (!allowed.includes(user.role)) {
      throw new ForbiddenError(`Role ${user.role} not allowed; requires ${allowed.join('|')}`);
    }
    await next();
  };
}
