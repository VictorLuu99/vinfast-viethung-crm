import { Hono } from 'hono';
import { z } from 'zod';
import type { CloudflareBindings, RequestContext } from '../../env.js';
import { requireAuth } from '../../middleware/requireAuth.js';
import { requireRole } from '../../middleware/requireRole.js';
import { createDb } from '../../lib/db.js';
import { BadRequestError, NotFoundError } from '../../lib/errors.js';
import { createPushRepo } from './repo.js';
import { createPushService } from './service.js';
import { createSender } from './sender.js';

const subscribeSchema = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
  userAgent: z.string().nullish(),
});

export const pushRoutes = new Hono<{ Bindings: CloudflareBindings; Variables: RequestContext }>();

pushRoutes.use('*', requireAuth);

pushRoutes.post('/subscribe', async (c) => {
  const user = c.get('user')!;
  const parsed = subscribeSchema.safeParse(await c.req.json().catch(() => ({})));
  if (!parsed.success) {
    throw new BadRequestError('Invalid subscribe payload', parsed.error.flatten());
  }
  const body = parsed.data;
  const repo = createPushRepo(createDb(c.env.DB));
  const id = await repo.upsert({
    userId: user.id,
    endpoint: body.endpoint,
    p256dhKey: body.keys.p256dh,
    authKey: body.keys.auth,
    userAgent: body.userAgent ?? c.req.header('user-agent') ?? null,
  });
  return c.json({ data: { id } });
});

pushRoutes.delete('/subscribe/:id', async (c) => {
  const user = c.get('user')!;
  const id = c.req.param('id');
  const repo = createPushRepo(createDb(c.env.DB));
  const deleted = await repo.deleteByIdForUser(id, user.id);
  if (!deleted) throw new NotFoundError('Subscription not found');
  return c.json({ data: { ok: true } });
});

pushRoutes.post('/test', requireRole('super_admin', 'admin'), async (c) => {
  const user = c.get('user')!;
  const sender = createSender({
    vapidPublicKey: c.env.VAPID_PUBLIC_KEY,
    vapidPrivateKey: c.env.VAPID_PRIVATE_KEY,
    vapidSubject: c.env.VAPID_SUBJECT,
  });
  const service = createPushService({ db: createDb(c.env.DB), sender });
  await service.notifyUser(user.id, {
    title: 'Test thông báo',
    body: 'Nếu bạn thấy thông báo này, push đang hoạt động.',
    deepLinkUrl: '/',
  });
  return c.json({ data: { ok: true } });
});
