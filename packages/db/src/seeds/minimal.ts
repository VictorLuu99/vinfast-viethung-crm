import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { newId } from '@crm/shared/utils/ulid';
import { branches, users, leadSources, vehicleModels } from '../schema.js';

export interface SeedOptions {
  /** Caller hashes the password since we don't want crypto deps in this package. */
  superAdminPasswordHash: string;
}

/**
 * Minimal seed for local dev first-run and for tests.
 * Creates: 6 branches, 11 lead sources, 10 vehicle models, 1 super_admin user.
 * Idempotent: skips rows that already exist (checked by primary key via onConflictDoNothing).
 */
export async function seedMinimal(
  db: DrizzleD1Database<Record<string, never>>,
  opts: SeedOptions,
): Promise<void> {
  const now = Date.now();

  const branchRows = [
    { id: 'cs1', code: 'CS1', name: 'Việt Hùng - CS1' },
    { id: 'cs2', code: 'CS2', name: 'Việt Hùng - CS2' },
    { id: 'cs3', code: 'CS3', name: 'Việt Hùng - CS3' },
    { id: 'cs4', code: 'CS4', name: 'Việt Hùng - CS4' },
    { id: 'cs5', code: 'CS5', name: 'Việt Hùng - CS5' },
    { id: 'cs6', code: 'CS6', name: 'Việt Hùng - CS6' },
  ].map((b) => ({
    ...b,
    address: null,
    telegramGroupId: null,
    active: true,
    createdAt: now,
    updatedAt: now,
  }));

  await db.insert(branches).values(branchRows).onConflictDoNothing();

  const sourceRows = [
    { id: 'fb_ads', name: 'FB Ads', icon: '📘', sortOrder: 1 },
    { id: 'comment_fb', name: 'Comment FB', icon: '💬', sortOrder: 2 },
    { id: 'inbox_fb', name: 'Inbox FB', icon: '📨', sortOrder: 3 },
    { id: 'zalo', name: 'Zalo OA', icon: '🟦', sortOrder: 4 },
    { id: 'call_in', name: 'Gọi đến', icon: '📞', sortOrder: 5 },
    { id: 'website', name: 'Website', icon: '🌐', sortOrder: 6 },
    { id: 'referral', name: 'Giới thiệu', icon: '🤝', sortOrder: 7 },
    { id: 'tiktok', name: 'TikTok', icon: '🎵', sortOrder: 8 },
    { id: 'event', name: 'Sự kiện', icon: '🎪', sortOrder: 9 },
    { id: 'old_customer', name: 'Khách cũ sửa chữa', icon: '🔧', sortOrder: 10 },
    { id: 'carry_over', name: 'Chuyển tháng trước', icon: '📅', sortOrder: 11 },
  ].map((s) => ({ ...s, active: true }));

  await db.insert(leadSources).values(sourceRows).onConflictDoNothing();

  const vehicleRows = [
    { id: 'feliz-s', name: 'Feliz S', category: 'scooter', basePrice: 29900000 },
    { id: 'feliz-2025', name: 'Feliz 2025', category: 'scooter', basePrice: 32500000 },
    { id: 'evo-lite', name: 'Evo Lite', category: 'scooter', basePrice: 22000000 },
    { id: 'evo-grand', name: 'Evo Grand', category: 'scooter', basePrice: 25000000 },
    { id: 'evo-max', name: 'Evo Max', category: 'scooter', basePrice: 27500000 },
    { id: 'klara-s', name: 'Klara S', category: 'scooter', basePrice: 37000000 },
    { id: 'klara-a2', name: 'Klara A2', category: 'scooter', basePrice: 34000000 },
    { id: 'vento-neo', name: 'Vento Neo', category: 'scooter', basePrice: 56000000 },
    { id: 'theon-s', name: 'Theon S', category: 'motorbike', basePrice: 72000000 },
    { id: 'tempest', name: 'Tempest', category: 'motorbike', basePrice: 79000000 },
  ].map((v, i) => ({ ...v, active: true, sortOrder: i + 1 }));

  await db.insert(vehicleModels).values(vehicleRows).onConflictDoNothing();

  await db
    .insert(users)
    .values({
      id: newId(),
      username: 'ceo',
      passwordHash: opts.superAdminPasswordHash,
      mustChangePassword: true,
      fullName: 'CEO Việt Hùng',
      displayName: 'CEO Việt Hùng',
      role: 'super_admin',
      branchId: null,
      telegramChatId: null,
      telegramUsername: null,
      phone: null,
      active: true,
      createdAt: now,
      updatedAt: now,
    })
    .onConflictDoNothing();
}
