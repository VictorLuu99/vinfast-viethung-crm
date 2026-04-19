import type { CloudflareBindings } from './env.js';
import { createDb } from './lib/db.js';
import { createNotificationsRepo } from './modules/notifications/repo.js';
import { dispatchPendingNotifications } from './modules/notifications/service.js';
import { checkStaleLeads, checkHotLeads } from './modules/notifications/stale.js';
import { sendDailyReports, sendWeeklyReports, sendMonthlyReports } from './modules/notifications/reports.js';
import { createSessionRepo } from './modules/telegram/session.js';

export async function handleScheduled(
  event: { cron: string; scheduledTime: number },
  env: CloudflareBindings,
): Promise<void> {
  const db = createDb(env.DB);

  switch (event.cron) {
    case '*/5 * * * *': {
      const repo = createNotificationsRepo(db);
      const r = await dispatchPendingNotifications({ repo, botToken: env.TELEGRAM_BOT_TOKEN });
      const sessionRepo = createSessionRepo(db);
      const cleaned = await sessionRepo.cleanupExpired();
      console.log(JSON.stringify({ cron: 'dispatch', sent: r.sent, failed: r.failed, sessionsCleaned: cleaned }));
      break;
    }
    case '*/15 * * * *': {
      const stale = await checkStaleLeads(db, env.APP_URL);
      const hot = await checkHotLeads(db, env.APP_URL);
      console.log(JSON.stringify({ cron: 'stale', stale24h: stale.alerted, hot3d: hot.alerted }));
      break;
    }
    case '0 1 * * *': {
      const r = await sendDailyReports(db);
      console.log(JSON.stringify({ cron: 'daily', sent: r.sent }));
      break;
    }
    case '0 1 * * 1': {
      const r = await sendWeeklyReports(db);
      console.log(JSON.stringify({ cron: 'weekly', sent: r.sent }));
      break;
    }
    case '0 1 1 * *': {
      const r = await sendMonthlyReports(db);
      console.log(JSON.stringify({ cron: 'monthly', sent: r.sent }));
      break;
    }
    default:
      console.warn(`Unknown cron: ${event.cron}`);
  }
}
