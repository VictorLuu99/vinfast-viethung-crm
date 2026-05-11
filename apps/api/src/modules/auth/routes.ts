import { Hono } from 'hono';
import { setCookie, deleteCookie } from 'hono/cookie';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { users } from '@crm/db';
import { loginInputSchema, changePasswordInputSchema } from '@crm/shared/schemas';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { createDb } from '../../lib/db.js';
import { createAuthRepo } from './repo.js';
import { loginService, changePasswordService, JWT_EXPIRES_SECONDS } from './service.js';
import { requireAuth, AUTH_COOKIE, getUser } from '../../middleware/requireAuth.js';

export const authRoutes = new Hono<{
  Bindings: CloudflareBindings;
  Variables: RequestContext;
}>();

authRoutes.post('/login', async (c) => {
  const input = loginInputSchema.parse(await c.req.json());
  const repo = createAuthRepo(createDb(c.env.DB));
  const result = await loginService({ repo, jwtSecret: c.env.JWT_SECRET }, input);

  setCookie(c, AUTH_COOKIE, result.token, {
    httpOnly: true,
    secure: c.env.ENVIRONMENT !== 'development' && c.env.ENVIRONMENT !== 'test',
    sameSite: 'Strict',
    path: '/',
    maxAge: JWT_EXPIRES_SECONDS,
  });

  return c.json({ user: result.user });
});

authRoutes.post('/logout', (c) => {
  deleteCookie(c, AUTH_COOKIE, { path: '/' });
  return c.json({ ok: true });
});

authRoutes.get('/me', requireAuth, async (c) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const u = getUser(c as any);
  const repo = createAuthRepo(createDb(c.env.DB));
  const row = await repo.findById(u.id);
  if (!row) return c.json({ error: { code: 'not_found', message: 'User not found' } }, 404);
  return c.json({
    user: {
      id: row.id,
      username: row.username,
      role: row.role,
      branchId: row.branchId,
      fullName: row.fullName,
      displayName: row.displayName,
      mustChangePassword: row.mustChangePassword,
      telegramChatId: row.telegramChatId,
      pushEnabled: row.pushEnabled,
    },
  });
});

authRoutes.post('/change-password', requireAuth, async (c) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const u = getUser(c as any);
  const input = changePasswordInputSchema.parse(await c.req.json());
  const repo = createAuthRepo(createDb(c.env.DB));
  await changePasswordService({ repo, jwtSecret: c.env.JWT_SECRET }, u.id, input);
  return c.json({ ok: true });
});

authRoutes.post('/bind-telegram', requireAuth, async (c) => {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const u = getUser(c as any);
  const { chatId } = z.object({ chatId: z.string().min(1) }).parse(await c.req.json());
  const db = createDb(c.env.DB);
  await db.update(users).set({ telegramChatId: chatId, updatedAt: Date.now() }).where(eq(users.id, u.id));
  return c.json({ ok: true });
});
