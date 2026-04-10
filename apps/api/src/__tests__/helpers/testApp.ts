import { env, applyD1Migrations } from 'cloudflare:test';
import { createApp } from '../../app.js';
import { createDb } from '../../lib/db.js';
import { seedTest, type TestSeedResult } from '@crm/db/seeds/test';
import { hashPassword } from '../../lib/password.js';
import type { DrizzleD1Database } from 'drizzle-orm/d1';
import type { CloudflareBindings } from '../../env.js';

declare module 'cloudflare:test' {
  interface ProvidedEnv extends CloudflareBindings {
    TEST_MIGRATIONS: Array<{ name: string; queries: string[] }>;
  }
}

export const TEST_PASSWORD = 'TestPass123';
let cachedHash: string | null = null;

export async function getTestPasswordHash(): Promise<string> {
  if (!cachedHash) cachedHash = await hashPassword(TEST_PASSWORD);
  return cachedHash;
}

export async function setupTestApp(): Promise<{
  app: ReturnType<typeof createApp>;
  env: typeof env;
  seeds: TestSeedResult;
}> {
  await applyD1Migrations(env.DB, env.TEST_MIGRATIONS);
  const db = createDb(env.DB);
  const hash = await getTestPasswordHash();
  const seeds = await seedTest(db as unknown as DrizzleD1Database<Record<string, never>>, { testPasswordHash: hash });
  const app = createApp();
  return { app, env, seeds };
}

/** Helper to call the app with a signed auth cookie for the given user id. */
export async function authedFetch(
  app: ReturnType<typeof createApp>,
  envBindings: any,
  userId: string,
  input: string,
  init?: RequestInit,
): Promise<Response> {
  const { signJwt } = await import('../../lib/jwt.js');
  const token = await signJwt({ sub: userId }, envBindings.JWT_SECRET, 3600);
  const headers = new Headers(init?.headers);
  headers.set('Cookie', `auth=${token}`);
  return app.fetch(
    new Request(`http://test.local${input}`, { ...init, headers }),
    envBindings,
  );
}
