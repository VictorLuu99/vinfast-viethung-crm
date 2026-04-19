import { describe, it, expect } from 'vitest';
import { setupTestApp } from '../helpers/testApp.js';
import { createDb } from '../../lib/db.js';
import { notificationLog, users } from '@crm/db';
import { eq } from 'drizzle-orm';
import { closePurchaseService } from '../../modules/leads/service.js';
import { createLeadsRepo } from '../../modules/leads/repo.js';
import { createCustomersRepo } from '../../modules/customers/repo.js';
import { createUsersRepo } from '../../modules/users/repo.js';
import type { AuthedUser } from '../../env.js';

async function createLeadDirect(
  db: ReturnType<typeof createDb>,
  opts: {
    assignedSaleId: string | null;
    branchId: string | null;
    customerName: string;
    phone: string;
    createdBy: string;
  },
) {
  const { customers, leads } = await import('@crm/db');
  const { newId } = await import('@crm/shared/utils/ulid');
  const now = Date.now();
  const customerId = newId();
  await db.insert(customers).values({
    id: customerId,
    phone: opts.phone,
    fullName: opts.customerName,
    area: null,
    notes: null,
    firstSeenAt: now,
    lastSeenAt: now,
    totalLeads: 1,
    hasPurchased: false,
    createdAt: now,
    updatedAt: now,
  });
  const leadId = newId();
  await db.insert(leads).values({
    id: leadId,
    customerId,
    branchId: opts.branchId,
    assignedSaleId: opts.assignedSaleId,
    sourceId: 'fb_ads',
    status: 'new',
    priority: 'warm',
    receivedAt: now,
    assignedAt: opts.assignedSaleId ? now : null,
    acceptedAt: now,
    lastStatusAt: now,
    saleNote: null,
    adminNote: null,
    closedAt: null,
    createdBy: opts.createdBy,
    createdAt: now,
    updatedAt: now,
  });
  return { leadId, customerId };
}

function makeDeps(db: ReturnType<typeof createDb>) {
  return {
    db,
    leadsRepo: createLeadsRepo(db),
    customersRepo: createCustomersRepo(db),
    usersRepo: createUsersRepo(db),
  };
}

function saleActor(id: string, branchId: string | null): AuthedUser {
  return {
    id,
    username: 'x',
    role: 'sale',
    branchId,
    mustChangePassword: false,
  };
}

function superAdminActor(id: string): AuthedUser {
  return {
    id,
    username: 'ceo',
    role: 'super_admin',
    branchId: null,
    mustChangePassword: false,
  };
}

const PURCHASE_INPUT = {
  vehicleModelId: 'feliz-2025',
  color: 'Đen',
  salePrice: 32500000,
  paymentMethod: 'cash' as const,
  invoiceNumber: null,
  purchasedAt: undefined,
};

describe('emitLeadPurchased — personal DM to sale', () => {
  it('inserts purchase_celebration_sale_dm with keyboard when sale has telegramChatId', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    await db
      .update(users)
      .set({ telegramChatId: '555001001' })
      .where(eq(users.id, seeds.saleCs1A.id));

    const { leadId } = await createLeadDirect(db, {
      assignedSaleId: seeds.saleCs1A.id,
      branchId: 'cs1',
      customerName: 'KH Test',
      phone: '+84900000001',
      createdBy: seeds.marketing.id,
    });

    const deps = makeDeps(db);
    await closePurchaseService(
      deps,
      saleActor(seeds.saleCs1A.id, 'cs1'),
      leadId,
      PURCHASE_INPUT,
    );

    const notis = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.relatedLeadId, leadId));

    const dm = notis.find((n) => n.type === 'purchase_celebration_sale_dm');
    expect(dm).toBeDefined();
    expect(dm?.targetChatId).toBe('555001001');
    expect(dm?.targetUserId).toBe(seeds.saleCs1A.id);
    expect(dm?.payload).toContain('Tổng xe tháng này của bạn: 1');
    expect(dm?.payload).toContain('Chúc mừng');
    expect(dm?.replyMarkup).toBeTruthy();

    const kb = JSON.parse(dm!.replyMarkup as string) as {
      inline_keyboard: Array<Array<{ text: string; callback_data: string }>>;
    };
    expect(kb.inline_keyboard.length).toBe(1);
    expect(kb.inline_keyboard[0]?.length).toBe(2);
    expect(kb.inline_keyboard[0]?.[0]?.text).toContain('Báo cáo tôi');
    expect(kb.inline_keyboard[0]?.[0]?.callback_data).toBe('rp.me');
    expect(kb.inline_keyboard[0]?.[1]?.text).toContain('Menu');
    expect(kb.inline_keyboard[0]?.[1]?.callback_data).toBe('menu');
  });

  it('does not insert DM when lead has no assignedSaleId (group only)', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    const { leadId } = await createLeadDirect(db, {
      assignedSaleId: null,
      branchId: 'cs1',
      customerName: 'Unassigned',
      phone: '+84900000002',
      createdBy: seeds.marketing.id,
    });

    const deps = makeDeps(db);
    await closePurchaseService(
      deps,
      superAdminActor(seeds.superAdmin.id),
      leadId,
      PURCHASE_INPUT,
    );

    const notis = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.relatedLeadId, leadId));

    expect(notis.find((n) => n.type === 'purchase_celebration_sale_dm')).toBeUndefined();
  });

  it('does not insert DM when sale has no telegramChatId', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    // seeds.saleCs1A.telegramChatId is null from seed; do not update it.

    const { leadId } = await createLeadDirect(db, {
      assignedSaleId: seeds.saleCs1A.id,
      branchId: 'cs1',
      customerName: 'No Chat',
      phone: '+84900000003',
      createdBy: seeds.marketing.id,
    });

    const deps = makeDeps(db);
    await closePurchaseService(
      deps,
      saleActor(seeds.saleCs1A.id, 'cs1'),
      leadId,
      PURCHASE_INPUT,
    );

    const notis = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.relatedLeadId, leadId));

    expect(notis.find((n) => n.type === 'purchase_celebration_sale_dm')).toBeUndefined();
  });

  it('second close in same month reports monthly total = 2', async () => {
    const { env, seeds } = await setupTestApp();
    const db = createDb(env.DB);

    await db
      .update(users)
      .set({ telegramChatId: '555002002' })
      .where(eq(users.id, seeds.saleCs1A.id));

    const { leadId: leadId1 } = await createLeadDirect(db, {
      assignedSaleId: seeds.saleCs1A.id,
      branchId: 'cs1',
      customerName: 'First',
      phone: '+84900000010',
      createdBy: seeds.marketing.id,
    });
    const { leadId: leadId2 } = await createLeadDirect(db, {
      assignedSaleId: seeds.saleCs1A.id,
      branchId: 'cs1',
      customerName: 'Second',
      phone: '+84900000011',
      createdBy: seeds.marketing.id,
    });

    const deps = makeDeps(db);
    const actor = saleActor(seeds.saleCs1A.id, 'cs1');
    await closePurchaseService(deps, actor, leadId1, PURCHASE_INPUT);
    await closePurchaseService(deps, actor, leadId2, PURCHASE_INPUT);

    const notis = await db
      .select()
      .from(notificationLog)
      .where(eq(notificationLog.relatedLeadId, leadId2));

    const dm = notis.find((n) => n.type === 'purchase_celebration_sale_dm');
    expect(dm).toBeDefined();
    expect(dm?.payload).toContain('Tổng xe tháng này của bạn: 2');
  });
});
