import type { CloudflareBindings } from './env.js';
import { createDb } from './lib/db.js';
import { createNotificationsRepo } from './modules/notifications/repo.js';
import { dispatchPendingNotifications } from './modules/notifications/service.js';
import { checkStaleLeads, checkHotLeads } from './modules/notifications/stale.js';
import { sendDailyReports, sendWeeklyReports, sendMonthlyReports } from './modules/notifications/reports.js';
import { createSessionRepo } from './modules/telegram/session.js';
import { createQuotesRepo } from './modules/quotes/repo.js';
import { expireDueQuotesService } from './modules/quotes/service.js';
import { createOrdersRepo } from './modules/orders/repo.js';
import { autoCancelStaleDraftsService } from './modules/orders/service.js';
import { createTasksRepo } from './modules/tasks/repo.js';
import { enqueueTaskRemindersService, markOverdueTasksService } from './modules/tasks/service.js';
import { createCustomersRepo } from './modules/customers/repo.js';
import { generateMaintenanceTasksService } from './modules/customers/service.js';

export async function handleScheduled(
  event: { cron: string; scheduledTime: number },
  env: CloudflareBindings,
): Promise<void> {
  const db = createDb(env.DB);

  // When "false", pause all Telegram-notification work but keep DB-maintenance
  // cron work running. Unset/any other value keeps notifications enabled.
  const notificationsEnabled = env.TELEGRAM_NOTIFICATIONS_ENABLED !== 'false';

  switch (event.cron) {
    case '*/5 * * * *': {
      const repo = createNotificationsRepo(db);
      const now = Date.now();

      // Telegram: dispatch pending notifications (gated)
      let sent = 0;
      let failed = 0;
      if (notificationsEnabled) {
        const r = await dispatchPendingNotifications({ repo, botToken: env.TELEGRAM_BOT_TOKEN });
        sent = r.sent;
        failed = r.failed;
      }

      // DB maintenance: expire stale telegram sessions
      const sessionRepo = createSessionRepo(db);
      const cleaned = await sessionRepo.cleanupExpired();

      const tasksRepo = createTasksRepo(db);
      // Telegram: enqueue reminders FIRST (gated), then mark overdue (DB, spec order)
      let tasksReminded = 0;
      if (notificationsEnabled) {
        tasksReminded = await enqueueTaskRemindersService(
          { repo: tasksRepo, notificationsRepo: repo },
          now,
        );
      }
      const tasksOverdue = await markOverdueTasksService({ repo: tasksRepo }, now);
      const customersRepo = createCustomersRepo(db);
      const maintenanceTasksCreated = await generateMaintenanceTasksService(
        { customersRepo, tasksRepo, db },
        now,
      );
      console.log(JSON.stringify({ cron: 'dispatch', notificationsEnabled, sent, failed, sessionsCleaned: cleaned, tasksReminded, tasksOverdue, maintenanceTasksCreated }));
      break;
    }
    case '*/15 * * * *': {
      // Telegram: stale/hot lead alerts (gated)
      let staleAlerted = 0;
      let hotAlerted = 0;
      if (notificationsEnabled) {
        const stale = await checkStaleLeads(db, env.APP_URL);
        const hot = await checkHotLeads(db, env.APP_URL);
        staleAlerted = stale.alerted;
        hotAlerted = hot.alerted;
      }

      // DB maintenance: expire due quotes + auto-cancel stale draft orders
      const quotesRepo = createQuotesRepo(db);
      const expired = await expireDueQuotesService({ repo: quotesRepo }, Date.now());
      const ordersRepo = createOrdersRepo(db);
      const ordersCancelled = await autoCancelStaleDraftsService({ repo: ordersRepo }, Date.now() - 7 * 86_400_000);
      console.log(JSON.stringify({ cron: 'stale', notificationsEnabled, stale24h: staleAlerted, hot3d: hotAlerted, quotesExpired: expired, ordersCancelled }));
      break;
    }
    case '0 1 * * *': {
      if (!notificationsEnabled) {
        console.log(JSON.stringify({ cron: 'daily', skipped: 'notifications disabled' }));
        break;
      }
      const r = await sendDailyReports(db);
      console.log(JSON.stringify({ cron: 'daily', sent: r.sent }));
      break;
    }
    case '0 1 * * 1': {
      if (!notificationsEnabled) {
        console.log(JSON.stringify({ cron: 'weekly', skipped: 'notifications disabled' }));
        break;
      }
      const r = await sendWeeklyReports(db);
      console.log(JSON.stringify({ cron: 'weekly', sent: r.sent }));
      break;
    }
    case '0 1 1 * *': {
      if (!notificationsEnabled) {
        console.log(JSON.stringify({ cron: 'monthly', skipped: 'notifications disabled' }));
        break;
      }
      const r = await sendMonthlyReports(db);
      console.log(JSON.stringify({ cron: 'monthly', sent: r.sent }));
      break;
    }
    default:
      console.warn(`Unknown cron: ${event.cron}`);
  }
}
