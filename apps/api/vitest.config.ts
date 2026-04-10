import { defineWorkersConfig } from '@cloudflare/vitest-pool-workers/config';
import path from 'node:path';
import { readFileSync, readdirSync } from 'node:fs';

const migrationsDir = path.resolve(__dirname, '../../packages/db/src/migrations');
const migrationFiles = readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()
  .map((f) => ({
    name: f,
    queries: readFileSync(path.join(migrationsDir, f), 'utf8')
      // Drizzle Kit uses `--> statement-breakpoint` as a delimiter between statements
      .split('--> statement-breakpoint')
      .map((q) => q.trim())
      .filter(Boolean),
  }));

export default defineWorkersConfig({
  test: {
    poolOptions: {
      workers: {
        singleWorker: true,
        miniflare: {
          compatibilityDate: '2024-10-04',
          compatibilityFlags: ['nodejs_compat'],
          d1Databases: ['DB'],
          bindings: {
            ENVIRONMENT: 'test',
            JWT_SECRET: 'test-secret-do-not-use-in-prod-0123456789',
            TELEGRAM_BOT_TOKEN: 'test-telegram-token',
            APP_URL: 'http://test.local',
            TEST_MIGRATIONS: migrationFiles,
          },
        },
      },
    },
  },
});
