import { createApp } from './app.js';
import { handleScheduled } from './scheduled.js';
import type { CloudflareBindings } from './env.js';

const app = createApp();

export default {
  fetch: app.fetch,
  async scheduled(
    event: { cron: string; scheduledTime: number },
    env: CloudflareBindings,
    ctx: ExecutionContext,
  ) {
    ctx.waitUntil(handleScheduled(event, env));
  },
};
