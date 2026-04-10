import type { DrizzleD1Database } from 'drizzle-orm/d1';
import { newId } from '@crm/shared/utils/ulid';
import {
  users,
  customers,
  leads,
  leadActivities,
} from '../schema.js';
import { seedMinimal } from './minimal.js';

export interface TestSeedResult {
  superAdmin: { id: string; username: string };
  marketing: { id: string; username: string };
  adminCs1: { id: string; username: string };
  adminCs2: { id: string; username: string };
  saleCs1A: { id: string; username: string };
  saleCs1B: { id: string; username: string };
  saleCs2A: { id: string; username: string };
  customerIds: string[];
  leadIds: string[];
}

/**
 * Fuller seed for integration tests and e2e: 6 branches, 10 sources, 10 vehicles,
 * 1 super_admin + 1 marketing + 2 admins + 3 sales, 1 existing customer (for dup testing),
 * 1 existing lead in 'considering' status assigned to linh.cs1.
 *
 * All test users share the same passwordHash (caller supplies).
 */
export async function seedTest(
  db: DrizzleD1Database<Record<string, never>>,
  opts: { testPasswordHash: string },
): Promise<TestSeedResult> {
  await seedMinimal(db, { superAdminPasswordHash: opts.testPasswordHash });

  const now = Date.now();

  const result: TestSeedResult = {
    superAdmin: { id: '', username: 'ceo' },
    marketing: { id: newId(), username: 'mkt.trang' },
    adminCs1: { id: newId(), username: 'admin.cs1' },
    adminCs2: { id: newId(), username: 'admin.cs2' },
    saleCs1A: { id: newId(), username: 'linh.cs1' },
    saleCs1B: { id: newId(), username: 'phuong.cs1' },
    saleCs2A: { id: newId(), username: 'thanh.cs2' },
    customerIds: [],
    leadIds: [],
  };

  // Look up super admin id (seeded by minimal — uses fresh ULID, lookup by username)
  const rows = await db.select().from(users);
  const superRow = rows.find((r) => r.username === 'ceo');
  if (!superRow) throw new Error('Seed error: ceo user missing after minimal seed');
  result.superAdmin.id = superRow.id;

  const baseUser = {
    passwordHash: opts.testPasswordHash,
    mustChangePassword: false,
    telegramChatId: null,
    telegramUsername: null,
    phone: null,
    active: true,
    createdAt: now,
    updatedAt: now,
  };

  await db.insert(users).values([
    {
      ...baseUser,
      id: result.marketing.id,
      username: result.marketing.username,
      fullName: 'Chị Trang',
      displayName: 'Chị Trang - MKT',
      role: 'marketing',
      branchId: null,
    },
    {
      ...baseUser,
      id: result.adminCs1.id,
      username: result.adminCs1.username,
      fullName: 'Admin CS1',
      displayName: 'Admin CS1',
      role: 'admin',
      branchId: 'cs1',
    },
    {
      ...baseUser,
      id: result.adminCs2.id,
      username: result.adminCs2.username,
      fullName: 'Admin CS2',
      displayName: 'Admin CS2',
      role: 'admin',
      branchId: 'cs2',
    },
    {
      ...baseUser,
      id: result.saleCs1A.id,
      username: result.saleCs1A.username,
      fullName: 'Chị Linh',
      displayName: 'Chị Linh - CS1',
      role: 'sale',
      branchId: 'cs1',
    },
    {
      ...baseUser,
      id: result.saleCs1B.id,
      username: result.saleCs1B.username,
      fullName: 'Chị Phương',
      displayName: 'Chị Phương - CS1',
      role: 'sale',
      branchId: 'cs1',
    },
    {
      ...baseUser,
      id: result.saleCs2A.id,
      username: result.saleCs2A.username,
      fullName: 'Chị Thanh',
      displayName: 'Chị Thanh - CS2',
      role: 'sale',
      branchId: 'cs2',
    },
  ]);

  // Existing customer for duplicate testing
  const cust1Id = newId();
  result.customerIds.push(cust1Id);
  await db.insert(customers).values({
    id: cust1Id,
    phone: '+84985880986',
    fullName: 'Nguyễn Huy Cường',
    area: 'Phúc Yên',
    notes: null,
    firstSeenAt: now - 86400000 * 30,
    lastSeenAt: now - 86400000 * 5,
    totalLeads: 1,
    hasPurchased: false,
    createdAt: now - 86400000 * 30,
    updatedAt: now - 86400000 * 5,
  });

  // One existing lead for the above customer — status considering, assigned to linh.cs1
  const lead1Id = newId();
  result.leadIds.push(lead1Id);
  await db.insert(leads).values({
    id: lead1Id,
    customerId: cust1Id,
    branchId: 'cs1',
    assignedSaleId: result.saleCs1A.id,
    sourceId: 'carry_over',
    status: 'considering',
    priority: 'hot',
    receivedAt: now - 86400000 * 5,
    assignedAt: now - 86400000 * 5,
    acceptedAt: now - 86400000 * 5 + 1000,
    lastStatusAt: now - 86400000 * 2,
    saleNote: 'Khách đang cân nhắc Feliz 2025',
    adminNote: 'KH từ T3 chuyển',
    closedAt: null,
    createdBy: result.marketing.id,
    createdAt: now - 86400000 * 5,
    updatedAt: now - 86400000 * 2,
  });

  await db.insert(leadActivities).values({
    id: newId(),
    leadId: lead1Id,
    userId: result.marketing.id,
    type: 'created',
    fromValue: null,
    toValue: null,
    content: null,
    createdAt: now - 86400000 * 5,
  });

  return result;
}
