import type { D1Database } from '@cloudflare/workers-types';

export interface CloudflareBindings {
  DB: D1Database;
  ENVIRONMENT: 'development' | 'staging' | 'production' | 'test';
  JWT_SECRET: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  APP_URL: string;
  VAPID_PUBLIC_KEY: string;
  VAPID_PRIVATE_KEY: string;
  VAPID_SUBJECT: string;
  /**
   * Set to "false" to pause all Telegram-notification cron work (dispatch,
   * task reminders, stale/hot lead alerts, daily/weekly/monthly reports) while
   * keeping DB-maintenance cron work running. Unset/any other value = enabled.
   */
  TELEGRAM_NOTIFICATIONS_ENABLED?: string;
}

export interface AuthedUser {
  id: string;
  username: string;
  role: 'super_admin' | 'admin' | 'marketing' | 'sale';
  branchId: string | null;
  mustChangePassword: boolean;
}

export interface RequestContext {
  user?: AuthedUser;
}
