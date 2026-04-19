import type { D1Database } from '@cloudflare/workers-types';

export interface CloudflareBindings {
  DB: D1Database;
  ENVIRONMENT: 'development' | 'staging' | 'production' | 'test';
  JWT_SECRET: string;
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  APP_URL: string;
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
