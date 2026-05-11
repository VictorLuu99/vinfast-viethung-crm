import { and, eq, inArray, sql } from 'drizzle-orm';
import {
  orders,
  leads,
  quotes,
  users,
  branches,
  customers,
  vehicleVariants,
  vehicleModels,
  inventory,
  inventoryMovements,
  accessories,
} from '@crm/db';
import type { AppDb } from '../../lib/db.js';
import type { AuthedUser } from '../../env.js';

const DAY_MS = 86400000;

function defaultDateRange(): { dateFrom: number; dateTo: number } {
  const now = Date.now();
  return { dateFrom: now - 30 * DAY_MS, dateTo: now };
}

function scopeBranchId(actor: AuthedUser, requestedBranchId?: string): string | undefined {
  if (actor.role === 'admin') return actor.branchId ?? undefined;
  if (actor.role === 'sale') return actor.branchId ?? undefined;
  // super_admin & marketing: use requested or undefined (all)
  return requestedBranchId;
}

/* ============================================================
 * 1. Revenue Report
 * ============================================================ */

export interface RevenueRow {
  key: string;
  keyName: string;
  ordersCount: number;
  revenue: number;
}

export interface RevenueReportResult {
  rows: RevenueRow[];
  totalOrders: number;
  totalRevenue: number;
}

export async function revenueReportService(
  db: AppDb,
  actor: AuthedUser,
  opts: {
    dateFrom?: number;
    dateTo?: number;
    branchId?: string;
    saleId?: string;
    groupBy?: 'sale' | 'branch' | 'model' | 'day';
  },
): Promise<RevenueReportResult> {
  const defaults = defaultDateRange();
  const dateFrom = opts.dateFrom ?? defaults.dateFrom;
  const dateTo = opts.dateTo ?? defaults.dateTo;
  const dateToExclusive = dateTo + DAY_MS; // treat dateTo as inclusive end-of-day

  const groupBy = opts.groupBy ?? 'sale';

  // Scope
  const branchId = scopeBranchId(actor, opts.branchId);
  const saleId = actor.role === 'sale' ? actor.id : opts.saleId;

  const conditions: any[] = [
    eq(orders.status, 'delivered'),
    sql`${orders.deliveredAt} >= ${dateFrom}`,
    sql`${orders.deliveredAt} < ${dateToExclusive}`,
  ];
  if (branchId) conditions.push(eq(orders.branchId, branchId));
  if (saleId) conditions.push(eq(orders.assignedSaleId, saleId));

  const where = and(...conditions);

  let rows: RevenueRow[];

  if (groupBy === 'day') {
    const raw = await db
      .select({
        dayBucket: sql<number>`(${orders.deliveredAt} / ${DAY_MS}) * ${DAY_MS}`.as('day_bucket'),
        ordersCount: sql<number>`COUNT(*)`.as('orders_count'),
        revenue: sql<number>`COALESCE(SUM(${orders.finalPrice}), 0)`.as('revenue'),
      })
      .from(orders)
      .where(where)
      .groupBy(sql`(${orders.deliveredAt} / ${DAY_MS}) * ${DAY_MS}`);

    rows = raw.map((r) => {
      const ms = Number(r.dayBucket);
      const d = new Date(ms);
      const keyName = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
      return {
        key: String(ms),
        keyName,
        ordersCount: Number(r.ordersCount),
        revenue: Number(r.revenue),
      };
    });
  } else if (groupBy === 'sale') {
    const raw = await db
      .select({
        saleId: orders.assignedSaleId,
        ordersCount: sql<number>`COUNT(*)`.as('orders_count'),
        revenue: sql<number>`COALESCE(SUM(${orders.finalPrice}), 0)`.as('revenue'),
      })
      .from(orders)
      .where(where)
      .groupBy(orders.assignedSaleId);

    // Resolve names
    const saleIds = raw.map((r) => r.saleId).filter(Boolean) as string[];
    const saleRows = saleIds.length
      ? await db.select({ id: users.id, displayName: users.displayName }).from(users).where(inArray(users.id, saleIds))
      : [];
    const saleMap = new Map(saleRows.map((s) => [s.id, s.displayName]));

    rows = raw.map((r) => ({
      key: r.saleId ?? 'unknown',
      keyName: saleMap.get(r.saleId ?? '') ?? r.saleId ?? 'Không xác định',
      ordersCount: Number(r.ordersCount),
      revenue: Number(r.revenue),
    }));
  } else if (groupBy === 'branch') {
    const raw = await db
      .select({
        branchId: orders.branchId,
        ordersCount: sql<number>`COUNT(*)`.as('orders_count'),
        revenue: sql<number>`COALESCE(SUM(${orders.finalPrice}), 0)`.as('revenue'),
      })
      .from(orders)
      .where(where)
      .groupBy(orders.branchId);

    const branchIds = raw.map((r) => r.branchId);
    const branchRows = branchIds.length
      ? await db.select({ id: branches.id, name: branches.name }).from(branches).where(inArray(branches.id, branchIds))
      : [];
    const branchMap = new Map(branchRows.map((b) => [b.id, b.name]));

    rows = raw.map((r) => ({
      key: r.branchId,
      keyName: branchMap.get(r.branchId) ?? r.branchId,
      ordersCount: Number(r.ordersCount),
      revenue: Number(r.revenue),
    }));
  } else {
    // groupBy === 'model'
    const raw = await db
      .select({
        variantId: orders.variantId,
        ordersCount: sql<number>`COUNT(*)`.as('orders_count'),
        revenue: sql<number>`COALESCE(SUM(${orders.finalPrice}), 0)`.as('revenue'),
      })
      .from(orders)
      .where(where)
      .groupBy(orders.variantId);

    // Resolve model names via variant → model join
    const variantIds = raw.map((r) => r.variantId);
    let variantToModel: Map<string, string> = new Map();
    if (variantIds.length) {
      const variantRows = await db
        .select({ id: vehicleVariants.id, modelId: vehicleVariants.modelId, color: vehicleVariants.color })
        .from(vehicleVariants)
        .where(inArray(vehicleVariants.id, variantIds));
      const modelIds = [...new Set(variantRows.map((v) => v.modelId))];
      const modelRows = modelIds.length
        ? await db.select({ id: vehicleModels.id, name: vehicleModels.name }).from(vehicleModels).where(inArray(vehicleModels.id, modelIds))
        : [];
      const modelMap = new Map(modelRows.map((m) => [m.id, m.name]));
      variantToModel = new Map(variantRows.map((v) => [v.id, `${modelMap.get(v.modelId) ?? v.modelId} ${v.color}`]));
    }

    rows = raw.map((r) => ({
      key: r.variantId,
      keyName: variantToModel.get(r.variantId) ?? r.variantId,
      ordersCount: Number(r.ordersCount),
      revenue: Number(r.revenue),
    }));
  }

  const totalOrders = rows.reduce((s, r) => s + r.ordersCount, 0);
  const totalRevenue = rows.reduce((s, r) => s + r.revenue, 0);

  return { rows, totalOrders, totalRevenue };
}

/* ============================================================
 * 2. Inventory Turnover Report
 * ============================================================ */

export interface InventoryCurrentRow {
  itemType: string;
  itemId: string;
  name: string;
  branchId: string;
  quantity: number;
}

export interface InventoryTurnoverRow {
  itemType: string;
  itemId: string;
  name: string;
  branchId: string;
  soldQty: number;
}

export interface InventoryTurnoverResult {
  current: InventoryCurrentRow[];
  turnover: InventoryTurnoverRow[];
}

export async function inventoryTurnoverService(
  db: AppDb,
  actor: AuthedUser,
  opts: {
    dateFrom?: number;
    dateTo?: number;
    branchId?: string;
    itemType?: string;
  },
): Promise<InventoryTurnoverResult> {
  const defaults = defaultDateRange();
  const dateFrom = opts.dateFrom ?? defaults.dateFrom;
  const dateTo = opts.dateTo ?? defaults.dateTo;
  const dateToExclusive = dateTo + DAY_MS;

  const branchId = opts.branchId;

  // Current inventory snapshot
  const invConditions: any[] = [];
  if (branchId) invConditions.push(eq(inventory.branchId, branchId));
  if (opts.itemType) invConditions.push(eq(inventory.itemType, opts.itemType));

  const invRows = await db
    .select()
    .from(inventory)
    .where(invConditions.length ? and(...invConditions) : undefined);

  // Resolve names
  const variantIds = invRows.filter((r) => r.itemType === 'vehicle_variant').map((r) => r.itemId);
  const accIds = invRows.filter((r) => r.itemType === 'accessory').map((r) => r.itemId);

  const [variantRows, accRows, modelRows] = await Promise.all([
    variantIds.length
      ? db
          .select({ id: vehicleVariants.id, modelId: vehicleVariants.modelId, color: vehicleVariants.color })
          .from(vehicleVariants)
          .where(inArray(vehicleVariants.id, variantIds))
      : Promise.resolve([]),
    accIds.length
      ? db.select({ id: accessories.id, name: accessories.name }).from(accessories).where(inArray(accessories.id, accIds))
      : Promise.resolve([]),
    Promise.resolve([] as Array<{ id: string; name: string }>), // placeholder, resolved below
  ]);

  // Resolve model names for variants
  const modelIds = [...new Set(variantRows.map((v) => v.modelId))];
  const resolvedModelRows = modelIds.length
    ? await db.select({ id: vehicleModels.id, name: vehicleModels.name }).from(vehicleModels).where(inArray(vehicleModels.id, modelIds))
    : [];
  const modelMap = new Map(resolvedModelRows.map((m) => [m.id, m.name]));
  const variantMap = new Map(variantRows.map((v) => [v.id, `${modelMap.get(v.modelId) ?? v.modelId} ${v.color}`]));
  const accMap = new Map(accRows.map((a) => [a.id, a.name]));

  void modelRows; // suppress unused warning

  const current: InventoryCurrentRow[] = invRows.map((r) => ({
    itemType: r.itemType,
    itemId: r.itemId,
    branchId: r.branchId,
    quantity: r.quantity,
    name:
      r.itemType === 'vehicle_variant'
        ? (variantMap.get(r.itemId) ?? r.itemId)
        : (accMap.get(r.itemId) ?? r.itemId),
  }));

  // Turnover: sum(-delta) for reason='sale' in period
  const mvConditions: any[] = [
    eq(inventoryMovements.reason, 'sale'),
    sql`${inventoryMovements.createdAt} >= ${dateFrom}`,
    sql`${inventoryMovements.createdAt} < ${dateToExclusive}`,
  ];
  if (branchId) mvConditions.push(eq(inventoryMovements.branchId, branchId));
  if (opts.itemType) mvConditions.push(eq(inventoryMovements.itemType, opts.itemType));

  const turnoverRaw = await db
    .select({
      itemType: inventoryMovements.itemType,
      itemId: inventoryMovements.itemId,
      branchId: inventoryMovements.branchId,
      soldQty: sql<number>`SUM(-${inventoryMovements.delta})`.as('sold_qty'),
    })
    .from(inventoryMovements)
    .where(and(...mvConditions))
    .groupBy(inventoryMovements.itemType, inventoryMovements.itemId, inventoryMovements.branchId);

  // Resolve names for turnover rows
  const tvVariantIds = turnoverRaw.filter((r) => r.itemType === 'vehicle_variant').map((r) => r.itemId);
  const tvAccIds = turnoverRaw.filter((r) => r.itemType === 'accessory').map((r) => r.itemId);

  const [tvVariantRows, tvAccRows] = await Promise.all([
    tvVariantIds.length
      ? db
          .select({ id: vehicleVariants.id, modelId: vehicleVariants.modelId, color: vehicleVariants.color })
          .from(vehicleVariants)
          .where(inArray(vehicleVariants.id, tvVariantIds))
      : Promise.resolve([]),
    tvAccIds.length
      ? db.select({ id: accessories.id, name: accessories.name }).from(accessories).where(inArray(accessories.id, tvAccIds))
      : Promise.resolve([]),
  ]);

  const tvModelIds = [...new Set(tvVariantRows.map((v) => v.modelId))];
  const tvModelRows = tvModelIds.length
    ? await db.select({ id: vehicleModels.id, name: vehicleModels.name }).from(vehicleModels).where(inArray(vehicleModels.id, tvModelIds))
    : [];
  const tvModelMap = new Map(tvModelRows.map((m) => [m.id, m.name]));
  const tvVariantMap = new Map(tvVariantRows.map((v) => [v.id, `${tvModelMap.get(v.modelId) ?? v.modelId} ${v.color}`]));
  const tvAccMap = new Map(tvAccRows.map((a) => [a.id, a.name]));

  const turnover: InventoryTurnoverRow[] = turnoverRaw.map((r) => ({
    itemType: r.itemType,
    itemId: r.itemId,
    branchId: r.branchId,
    soldQty: Number(r.soldQty),
    name:
      r.itemType === 'vehicle_variant'
        ? (tvVariantMap.get(r.itemId) ?? r.itemId)
        : (tvAccMap.get(r.itemId) ?? r.itemId),
  }));

  return { current, turnover };
}

/* ============================================================
 * 3. Sale Performance Report
 * ============================================================ */

export interface SalePerformanceRow {
  saleId: string;
  displayName: string;
  branchId: string | null;
  leadsAssigned: number;
  quotesCreated: number;
  ordersCreated: number;
  ordersDelivered: number;
  conversionL2Q: number;
  conversionQ2O: number;
  revenue: number;
}

export interface SalePerformanceResult {
  rows: SalePerformanceRow[];
}

export async function salePerformanceService(
  db: AppDb,
  actor: AuthedUser,
  opts: {
    dateFrom?: number;
    dateTo?: number;
    branchId?: string;
    saleId?: string;
  },
): Promise<SalePerformanceResult> {
  const defaults = defaultDateRange();
  const dateFrom = opts.dateFrom ?? defaults.dateFrom;
  const dateTo = opts.dateTo ?? defaults.dateTo;
  const dateToExclusive = dateTo + DAY_MS;

  // Determine branchId scope
  const branchId = actor.role === 'admin' ? (actor.branchId ?? undefined) : opts.branchId;
  // If sale role: only own row
  const saleIdFilter = actor.role === 'sale' ? actor.id : opts.saleId;

  // Get candidate sale users
  const userConditions: any[] = [eq(users.role, 'sale'), eq(users.active, true)];
  if (branchId) userConditions.push(eq(users.branchId, branchId));
  if (saleIdFilter) userConditions.push(eq(users.id, saleIdFilter));

  const saleUsers = await db
    .select({ id: users.id, displayName: users.displayName, branchId: users.branchId })
    .from(users)
    .where(and(...userConditions));

  if (saleUsers.length === 0) return { rows: [] };

  const saleIds = saleUsers.map((s) => s.id);

  // Batch 4 aggregate queries
  const [leadsRaw, quotesRaw, ordersRaw, deliveredRaw] = await Promise.all([
    // Leads assigned in period
    db
      .select({
        saleId: leads.assignedSaleId,
        cnt: sql<number>`COUNT(*)`.as('cnt'),
      })
      .from(leads)
      .where(
        and(
          inArray(leads.assignedSaleId, saleIds),
          sql`${leads.createdAt} >= ${dateFrom}`,
          sql`${leads.createdAt} < ${dateToExclusive}`,
        ),
      )
      .groupBy(leads.assignedSaleId),

    // Quotes created in period
    db
      .select({
        saleId: quotes.createdBy,
        cnt: sql<number>`COUNT(*)`.as('cnt'),
      })
      .from(quotes)
      .where(
        and(
          inArray(quotes.createdBy, saleIds),
          sql`${quotes.createdAt} >= ${dateFrom}`,
          sql`${quotes.createdAt} < ${dateToExclusive}`,
        ),
      )
      .groupBy(quotes.createdBy),

    // Orders created (any status) in period
    db
      .select({
        saleId: orders.assignedSaleId,
        cnt: sql<number>`COUNT(*)`.as('cnt'),
      })
      .from(orders)
      .where(
        and(
          inArray(orders.assignedSaleId, saleIds),
          sql`${orders.createdAt} >= ${dateFrom}`,
          sql`${orders.createdAt} < ${dateToExclusive}`,
        ),
      )
      .groupBy(orders.assignedSaleId),

    // Delivered orders in period
    db
      .select({
        saleId: orders.assignedSaleId,
        cnt: sql<number>`COUNT(*)`.as('cnt'),
        revenue: sql<number>`COALESCE(SUM(${orders.finalPrice}), 0)`.as('revenue'),
      })
      .from(orders)
      .where(
        and(
          inArray(orders.assignedSaleId, saleIds),
          eq(orders.status, 'delivered'),
          sql`${orders.deliveredAt} >= ${dateFrom}`,
          sql`${orders.deliveredAt} < ${dateToExclusive}`,
        ),
      )
      .groupBy(orders.assignedSaleId),
  ]);

  const leadsMap = new Map(leadsRaw.filter((r) => r.saleId).map((r) => [r.saleId!, Number(r.cnt)]));
  const quotesMap = new Map(quotesRaw.filter((r) => r.saleId).map((r) => [r.saleId!, Number(r.cnt)]));
  const ordersMap = new Map(ordersRaw.filter((r) => r.saleId).map((r) => [r.saleId!, Number(r.cnt)]));
  const deliveredMap = new Map(deliveredRaw.filter((r) => r.saleId).map((r) => [r.saleId!, { cnt: Number(r.cnt), revenue: Number(r.revenue) }]));

  const rows: SalePerformanceRow[] = saleUsers.map((sale) => {
    const leadsAssigned = leadsMap.get(sale.id) ?? 0;
    const quotesCreated = quotesMap.get(sale.id) ?? 0;
    const ordersCreated = ordersMap.get(sale.id) ?? 0;
    const delivered = deliveredMap.get(sale.id) ?? { cnt: 0, revenue: 0 };

    const conversionL2Q = leadsAssigned > 0 ? Math.round((quotesCreated / leadsAssigned) * 100) : 0;
    const conversionQ2O = quotesCreated > 0 ? Math.round((ordersCreated / quotesCreated) * 100) : 0;

    return {
      saleId: sale.id,
      displayName: sale.displayName,
      branchId: sale.branchId,
      leadsAssigned,
      quotesCreated,
      ordersCreated,
      ordersDelivered: delivered.cnt,
      conversionL2Q,
      conversionQ2O,
      revenue: delivered.revenue,
    };
  });

  return { rows };
}

/* ============================================================
 * 4. Trade-In Report
 * ============================================================ */

export interface TradeInRow {
  orderId: string;
  code: string;
  customerName: string | null;
  customerPhone: string;
  variantSku: string;
  modelName: string;
  tradeInValue: number;
  finalPrice: number;
  branchName: string;
  saleName: string;
  deliveredAt: number | null;
}

export interface TradeInReportResult {
  rows: TradeInRow[];
  totalCount: number;
  totalTradeIn: number;
}

export async function tradeInReportService(
  db: AppDb,
  actor: AuthedUser,
  opts: {
    dateFrom?: number;
    dateTo?: number;
    branchId?: string;
  },
): Promise<TradeInReportResult> {
  const defaults = defaultDateRange();
  const dateFrom = opts.dateFrom ?? defaults.dateFrom;
  const dateTo = opts.dateTo ?? defaults.dateTo;
  const dateToExclusive = dateTo + DAY_MS;

  const branchId = scopeBranchId(actor, opts.branchId);
  const saleId = actor.role === 'sale' ? actor.id : undefined;

  const conditions: any[] = [
    eq(orders.status, 'delivered'),
    sql`${orders.tradeInValue} > 0`,
    sql`${orders.deliveredAt} >= ${dateFrom}`,
    sql`${orders.deliveredAt} < ${dateToExclusive}`,
  ];
  if (branchId) conditions.push(eq(orders.branchId, branchId));
  if (saleId) conditions.push(eq(orders.assignedSaleId, saleId));

  const orderRows = await db
    .select()
    .from(orders)
    .where(and(...conditions));

  if (orderRows.length === 0) return { rows: [], totalCount: 0, totalTradeIn: 0 };

  // Resolve related entities in parallel
  const customerIds = [...new Set(orderRows.map((o) => o.customerId))];
  const variantIds = [...new Set(orderRows.map((o) => o.variantId))];
  const branchIds = [...new Set(orderRows.map((o) => o.branchId))];
  const saleIds = [...new Set(orderRows.map((o) => o.assignedSaleId))];

  const [custRows, varRows, brnRows, saleRows] = await Promise.all([
    db
      .select({ id: customers.id, fullName: customers.fullName, phone: customers.phone })
      .from(customers)
      .where(inArray(customers.id, customerIds)),
    db
      .select({ id: vehicleVariants.id, sku: vehicleVariants.sku, modelId: vehicleVariants.modelId })
      .from(vehicleVariants)
      .where(inArray(vehicleVariants.id, variantIds)),
    db.select({ id: branches.id, name: branches.name }).from(branches).where(inArray(branches.id, branchIds)),
    db
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(inArray(users.id, saleIds)),
  ]);

  // Resolve model names
  const modelIds = [...new Set(varRows.map((v) => v.modelId))];
  const mRows = modelIds.length
    ? await db.select({ id: vehicleModels.id, name: vehicleModels.name }).from(vehicleModels).where(inArray(vehicleModels.id, modelIds))
    : [];

  const custMap = new Map(custRows.map((c) => [c.id, c]));
  const varMap = new Map(varRows.map((v) => [v.id, v]));
  const modelMap = new Map(mRows.map((m) => [m.id, m.name]));
  const brnMap = new Map(brnRows.map((b) => [b.id, b.name]));
  const saleMap = new Map(saleRows.map((s) => [s.id, s.displayName]));

  const rows: TradeInRow[] = orderRows.map((o) => {
    const cust = custMap.get(o.customerId);
    const variant = varMap.get(o.variantId);
    return {
      orderId: o.id,
      code: o.code,
      customerName: cust?.fullName ?? null,
      customerPhone: cust?.phone ?? '',
      variantSku: variant?.sku ?? o.variantId,
      modelName: modelMap.get(variant?.modelId ?? '') ?? '',
      tradeInValue: o.tradeInValue,
      finalPrice: o.finalPrice,
      branchName: brnMap.get(o.branchId) ?? o.branchId,
      saleName: saleMap.get(o.assignedSaleId) ?? o.assignedSaleId,
      deliveredAt: o.deliveredAt ?? null,
    };
  });

  const totalTradeIn = rows.reduce((s, r) => s + r.tradeInValue, 0);

  return { rows, totalCount: rows.length, totalTradeIn };
}
