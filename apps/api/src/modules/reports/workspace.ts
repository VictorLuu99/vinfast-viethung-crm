import { and, eq, inArray, sql } from 'drizzle-orm';
import { leads, tasks, quotes, orders, inventory, vehicleVariants, accessories } from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';

const LOW_STOCK_THRESHOLD = 3;

export interface WorkspaceSummary {
  todayTasks: { total: number; done: number; overdue: number; pending: number };
  activeLeads: { total: number; uncontacted: number; warm: number; hot: number };
  pendingQuotes: number;
  processingOrders: { draft: number; deposited: number };
  monthlyKpi: { ordersDelivered: number; revenue: number };
  lowStock?: Array<{ itemType: string; itemId: string; name: string | null; quantity: number; branchId: string }>;
}

export async function getWorkspaceSummaryService(
  db: AppDb,
  actor: AuthedUser,
): Promise<WorkspaceSummary> {
  const now = Date.now();
  const todayStart = Math.floor(now / 86400000) * 86400000;
  const todayEnd = todayStart + 86400000;

  const d = new Date();
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const monthEnd = new Date(d.getFullYear(), d.getMonth() + 1, 1).getTime();

  const role = actor.role;
  const branchId = actor.branchId ?? undefined;
  const saleId = actor.id;

  // Build scope predicates for each table
  function taskScope() {
    if (role === 'sale') return eq(tasks.assignedTo, saleId);
    if (role === 'admin' && branchId) return eq(tasks.branchId, branchId);
    return undefined;
  }

  function leadScope() {
    if (role === 'sale') return eq(leads.assignedSaleId, saleId);
    if (role === 'admin' && branchId) return eq(leads.branchId, branchId);
    return undefined;
  }

  function quoteScope() {
    if (role === 'sale') return eq(quotes.createdBy, saleId);
    if (role === 'admin' && branchId) return eq(quotes.branchId, branchId);
    return undefined;
  }

  function orderScope() {
    if (role === 'sale') return eq(orders.assignedSaleId, saleId);
    if (role === 'admin' && branchId) return eq(orders.branchId, branchId);
    return undefined;
  }

  const activeLeadStatuses = ['uncontacted', 'new', 'no_answer', 'considering', 'visited', 'closing', 'installment', 'deposit', 'waiting_stock'];

  // Active lead statuses = non-terminal
  const [
    todayTasksRows,
    activeLeadsRows,
    pendingQuotesRows,
    processingOrdersRows,
    monthlyKpiRows,
  ] = await Promise.all([
    // Tasks today: dueAt in [todayStart, todayEnd)
    db
      .select({
        status: tasks.status,
        cnt: sql<number>`COUNT(*)`.as('cnt'),
      })
      .from(tasks)
      .where(
        and(
          taskScope(),
          sql`${tasks.dueAt} >= ${todayStart}`,
          sql`${tasks.dueAt} < ${todayEnd}`,
        ),
      )
      .groupBy(tasks.status),

    // Active leads: not purchased or lost
    db
      .select({
        status: leads.status,
        priority: leads.priority,
        cnt: sql<number>`COUNT(*)`.as('cnt'),
      })
      .from(leads)
      .where(
        and(
          leadScope(),
          inArray(leads.status, activeLeadStatuses),
        ),
      )
      .groupBy(leads.status, leads.priority),

    // Pending quotes: status='sent' AND validUntil > now
    db
      .select({ cnt: sql<number>`COUNT(*)`.as('cnt') })
      .from(quotes)
      .where(
        and(
          quoteScope(),
          eq(quotes.status, 'sent'),
          sql`${quotes.validUntil} > ${now}`,
        ),
      ),

    // Processing orders: draft or deposited
    db
      .select({
        status: orders.status,
        cnt: sql<number>`COUNT(*)`.as('cnt'),
      })
      .from(orders)
      .where(
        and(
          orderScope(),
          inArray(orders.status, ['draft', 'deposited']),
        ),
      )
      .groupBy(orders.status),

    // Monthly KPI: delivered orders in current month
    db
      .select({
        cnt: sql<number>`COUNT(*)`.as('cnt'),
        revenue: sql<number>`COALESCE(SUM(${orders.finalPrice}), 0)`.as('revenue'),
      })
      .from(orders)
      .where(
        and(
          orderScope(),
          eq(orders.status, 'delivered'),
          sql`${orders.deliveredAt} >= ${monthStart}`,
          sql`${orders.deliveredAt} < ${monthEnd}`,
        ),
      ),
  ]);

  // Aggregate todayTasks
  let taskTotal = 0;
  let taskDone = 0;
  let taskOverdue = 0;
  let taskPending = 0;
  for (const row of todayTasksRows) {
    const c = Number(row.cnt);
    taskTotal += c;
    if (row.status === 'done') taskDone += c;
    else if (row.status === 'overdue') taskOverdue += c;
    else if (row.status === 'pending') taskPending += c;
  }

  // Aggregate activeLeads
  let leadTotal = 0;
  let leadUncontacted = 0;
  let leadWarm = 0;
  let leadHot = 0;
  for (const row of activeLeadsRows) {
    const c = Number(row.cnt);
    leadTotal += c;
    if (row.status === 'uncontacted') leadUncontacted += c;
    if (row.priority === 'hot') leadHot += c;
    else if (row.priority === 'warm') leadWarm += c;
  }

  const pendingQuotes = Number(pendingQuotesRows[0]?.cnt ?? 0);

  // Aggregate processingOrders
  let orderDraft = 0;
  let orderDeposited = 0;
  for (const row of processingOrdersRows) {
    const c = Number(row.cnt);
    if (row.status === 'draft') orderDraft += c;
    else if (row.status === 'deposited') orderDeposited += c;
  }

  const ordersDelivered = Number(monthlyKpiRows[0]?.cnt ?? 0);
  const revenue = Number(monthlyKpiRows[0]?.revenue ?? 0);

  const result: WorkspaceSummary = {
    todayTasks: { total: taskTotal, done: taskDone, overdue: taskOverdue, pending: taskPending },
    activeLeads: { total: leadTotal, uncontacted: leadUncontacted, warm: leadWarm, hot: leadHot },
    pendingQuotes,
    processingOrders: { draft: orderDraft, deposited: orderDeposited },
    monthlyKpi: { ordersDelivered, revenue },
  };

  // Low stock: only for admin and super_admin
  if (role === 'super_admin' || role === 'admin') {
    const invConditions: ReturnType<typeof and>[] = [];
    if (role === 'admin' && branchId) {
      invConditions.push(eq(inventory.branchId, branchId));
    }
    invConditions.push(sql`${inventory.quantity} <= ${LOW_STOCK_THRESHOLD}`);

    const invRows = await db.query.inventory.findMany({
      where: and(...invConditions),
      limit: 10,
      orderBy: (inv, { asc }) => [asc(inv.quantity)],
    });

    if (invRows.length === 0) {
      result.lowStock = [];
    } else {
      const variantIds = invRows.filter((r) => r.itemType === 'vehicle_variant').map((r) => r.itemId);
      const accIds = invRows.filter((r) => r.itemType === 'accessory').map((r) => r.itemId);

      const [variants, accs] = await Promise.all([
        variantIds.length
          ? db.query.vehicleVariants.findMany({ where: inArray(vehicleVariants.id, variantIds) })
          : Promise.resolve([]),
        accIds.length
          ? db.query.accessories.findMany({ where: inArray(accessories.id, accIds) })
          : Promise.resolve([]),
      ]);

      const variantById = new Map(variants.map((v) => [v.id, v]));
      const accById = new Map(accs.map((a) => [a.id, a]));

      result.lowStock = invRows.map((r) => {
        let name: string | null = null;
        if (r.itemType === 'vehicle_variant') {
          name = variantById.get(r.itemId)?.color ?? null;
        } else {
          name = accById.get(r.itemId)?.name ?? null;
        }
        return {
          itemType: r.itemType,
          itemId: r.itemId,
          name,
          quantity: r.quantity,
          branchId: r.branchId,
        };
      });
    }
  }

  return result;
}
