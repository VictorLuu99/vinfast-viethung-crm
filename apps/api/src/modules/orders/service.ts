import { newId } from '@crm/shared/utils/ulid';
import {
  canTransitionOrder,
  type CreateOrderInput,
  type UpdateOrderInput,
  type DepositInput,
  type DeliverInput,
  type CancelInput,
  type OrderStatus,
} from '@crm/shared';
import { eq, inArray } from 'drizzle-orm';
import {
  leads,
  customers,
  vehicleVariants,
  vehicleModels,
  branches,
  pricePolicies,
  accessories,
  type OrderInsert,
} from '@crm/db';
import { BadRequestError, NotFoundError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { AppDb } from '../../lib/db.js';
import { listScope, assertCanMutateOrder, assertCanViewOrder } from './access.js';
import type { createOrdersRepo } from './repo.js';
import type { createQuotesRepo } from '../quotes/repo.js';
import { createPricePoliciesRepo } from '../price-policies/repo.js';
import type { createInventoryRepo } from '../inventory/repo.js';
import { applySaleDeductionService } from '../inventory/service.js';
import { applyGiftBundleDeduction } from '../price-policies/service.js';

export interface OrdersServiceDeps {
  repo: ReturnType<typeof createOrdersRepo>;
  quotesRepo: ReturnType<typeof createQuotesRepo>;
  inventoryRepo: ReturnType<typeof createInventoryRepo>;
  policiesRepo: ReturnType<typeof createPricePoliciesRepo>;
  db: AppDb;
  actor: AuthedUser;
}

interface DiscountPayload {
  discountType: 'percent' | 'amount';
  discountValue: number;
}
interface GiftBundlePayload {
  items: { accessoryId: string; qty: number }[];
}
interface TradeInPayload {
  minDeduction: number;
  maxDeduction: number;
  notes?: string | null;
}

async function loadEntities(db: AppDb, leadId: string, variantId: string) {
  const lead = await db.query.leads.findFirst({ where: eq(leads.id, leadId) });
  if (!lead) throw new NotFoundError('Lead not found');
  if (!lead.branchId) throw new BadRequestError('Lead has no branch');

  const variant = await db.query.vehicleVariants.findFirst({
    where: eq(vehicleVariants.id, variantId),
  });
  if (!variant) throw new NotFoundError('Variant not found');
  if (!variant.active) throw new BadRequestError('Variant is not active');

  const model = await db.query.vehicleModels.findFirst({
    where: eq(vehicleModels.id, variant.modelId),
  });
  if (!model) throw new NotFoundError('Model not found');

  const branch = await db.query.branches.findFirst({ where: eq(branches.id, lead.branchId) });
  if (!branch) throw new NotFoundError('Branch not found');

  return { lead, variant, model, branch };
}

async function buildSnapshot(
  db: AppDb,
  variantPriceOverride: number | null,
  modelBasePrice: number | null,
  policyRows: Array<{ id: string; name: string; kind: string; payload: string }>,
  tradeInValue: number,
): Promise<{
  basePrice: number;
  totalDiscount: number;
  giftItemsJson: string | null;
  appliedPoliciesJson: string;
  finalPrice: number;
}> {
  const basePrice = variantPriceOverride ?? modelBasePrice ?? 0;
  if (!basePrice) throw new BadRequestError('Variant has no price (basePrice is null)');

  let totalDiscount = 0;
  const appliedSnapshot: any[] = [];
  const giftSnapshot: any[] = [];

  for (const p of policyRows) {
    const payload = JSON.parse(p.payload);
    appliedSnapshot.push({ policyId: p.id, name: p.name, kind: p.kind, payload });

    if (p.kind === 'discount') {
      const dp = payload as DiscountPayload;
      totalDiscount +=
        dp.discountType === 'percent'
          ? Math.round((basePrice * dp.discountValue) / 100)
          : dp.discountValue;
    } else if (p.kind === 'gift_bundle') {
      const gp = payload as GiftBundlePayload;
      const accessoryIds = gp.items.map((i) => i.accessoryId);
      const accs = accessoryIds.length
        ? await db.query.accessories.findMany({ where: inArray(accessories.id, accessoryIds) })
        : [];
      const accById = new Map(accs.map((a) => [a.id, a]));
      for (const item of gp.items) {
        const acc = accById.get(item.accessoryId);
        if (!acc) continue;
        giftSnapshot.push({
          accessoryId: item.accessoryId,
          qty: item.qty,
          name: acc.name,
          sku: acc.sku,
        });
      }
    } else if (p.kind === 'trade_in') {
      const tp = payload as TradeInPayload;
      if (tradeInValue < tp.minDeduction || tradeInValue > tp.maxDeduction) {
        throw new BadRequestError(
          `Trade-in value out of range for policy "${p.name}" (min ${tp.minDeduction}, max ${tp.maxDeduction})`,
        );
      }
    }
  }

  const finalPrice = Math.max(0, basePrice - totalDiscount - tradeInValue);

  return {
    basePrice,
    totalDiscount,
    giftItemsJson: giftSnapshot.length ? JSON.stringify(giftSnapshot) : null,
    appliedPoliciesJson: JSON.stringify(appliedSnapshot),
    finalPrice,
  };
}

export async function listOrdersService(
  deps: OrdersServiceDeps,
  opts: { leadId?: string; status?: string; branchId?: string; saleId?: string; dateFrom?: number; dateTo?: number },
) {
  const scope = listScope(deps.actor);
  const effectiveBranchId =
    deps.actor.role === 'super_admin' || deps.actor.role === 'marketing'
      ? opts.branchId
      : scope.branchId ?? opts.branchId;
  return deps.repo.listOrders({
    ...opts,
    branchId: effectiveBranchId,
    createdBy: scope.createdBy,
  });
}

export async function getOrderService(deps: OrdersServiceDeps, id: string) {
  const order = await deps.repo.getById(id);
  if (!order) throw new NotFoundError('Order not found');
  assertCanViewOrder(deps.actor, order);
  return order;
}

export async function createOrderService(deps: OrdersServiceDeps, input: CreateOrderInput) {
  const now = Date.now();

  // If quoteId provided — snapshot from quote
  if (input.quoteId) {
    const quote = await deps.quotesRepo.getById(input.quoteId);
    if (!quote) throw new NotFoundError('Quote not found');
    if (quote.status !== 'accepted') {
      throw new BadRequestError('Quote must be in accepted status to create an order from it');
    }

    // Check uniqueness: quote already has an order
    const existing = await deps.repo.getByQuoteId(input.quoteId);
    if (existing) throw new BadRequestError('An order already exists for this quote');

    const lead = await deps.db.query.leads.findFirst({ where: eq(leads.id, quote.leadId) });
    if (!lead) throw new NotFoundError('Lead not found');
    const branch = await deps.db.query.branches.findFirst({ where: eq(branches.id, quote.branchId) });
    if (!branch) throw new NotFoundError('Branch not found');

    const id = newId();
    const code = `DH-${branch.code.toUpperCase()}-${id.slice(-6).toUpperCase()}`;
    const depositAmount = input.depositAmount ?? 0;
    const remainingAmount = Math.max(0, quote.finalPrice - depositAmount);

    const insertRow: OrderInsert = {
      id,
      code,
      quoteId: input.quoteId,
      leadId: quote.leadId,
      customerId: lead.customerId,
      variantId: quote.variantId,
      branchId: quote.branchId,
      assignedSaleId: lead.assignedSaleId ?? deps.actor.id,
      status: 'draft',
      basePrice: quote.basePrice,
      totalDiscount: quote.totalDiscount,
      tradeInValue: quote.tradeInValue,
      finalPrice: quote.finalPrice,
      depositAmount,
      remainingAmount,
      paymentMethod: input.paymentMethod ?? null,
      giftItems: quote.giftItems,
      appliedPolicies: quote.appliedPolicies,
      vin: null,
      notes: input.notes ?? null,
      createdBy: deps.actor.id,
      createdAt: now,
      depositedAt: null,
      deliveredAt: null,
      completedAt: null,
      cancelledAt: null,
      cancelReason: null,
      updatedAt: now,
    };

    return deps.repo.create(insertRow);
  }

  // Direct order creation — replicate quote snapshot logic
  const { lead, variant, model, branch } = await loadEntities(deps.db, input.leadId, input.variantId);

  // RBAC
  if (deps.actor.role === 'sale' && lead.assignedSaleId !== deps.actor.id) {
    throw new NotFoundError('Lead not found');
  }
  if (deps.actor.role === 'admin' && deps.actor.branchId !== lead.branchId) {
    throw new NotFoundError('Lead not found');
  }

  // Load and validate policies
  const policyRows = input.policyIds.length
    ? await deps.db.query.pricePolicies.findMany({ where: inArray(pricePolicies.id, input.policyIds) })
    : [];

  if (policyRows.length !== input.policyIds.length) {
    throw new BadRequestError('Some policies not found');
  }

  const applicable = await deps.policiesRepo.listApplicable(input.variantId, lead.branchId!, Date.now());
  const applicableIds = new Set(applicable.map((p) => p.id));
  for (const p of policyRows) {
    if (!applicableIds.has(p.id)) {
      throw new BadRequestError(`Policy "${p.name}" is not applicable to this variant/branch`);
    }
  }

  const snapshot = await buildSnapshot(
    deps.db,
    variant.priceOverride,
    model.basePrice,
    policyRows,
    input.tradeInValue ?? 0,
  );

  const id = newId();
  const code = `DH-${branch.code.toUpperCase()}-${id.slice(-6).toUpperCase()}`;
  const depositAmount = input.depositAmount ?? 0;
  const remainingAmount = Math.max(0, snapshot.finalPrice - depositAmount);

  const insertRow: OrderInsert = {
    id,
    code,
    quoteId: null,
    leadId: input.leadId,
    customerId: lead.customerId,
    variantId: input.variantId,
    branchId: lead.branchId!,
    assignedSaleId: lead.assignedSaleId ?? deps.actor.id,
    status: 'draft',
    basePrice: snapshot.basePrice,
    totalDiscount: snapshot.totalDiscount,
    tradeInValue: input.tradeInValue ?? 0,
    finalPrice: snapshot.finalPrice,
    depositAmount,
    remainingAmount,
    paymentMethod: input.paymentMethod ?? null,
    giftItems: snapshot.giftItemsJson,
    appliedPolicies: snapshot.appliedPoliciesJson,
    vin: null,
    notes: input.notes ?? null,
    createdBy: deps.actor.id,
    createdAt: now,
    depositedAt: null,
    deliveredAt: null,
    completedAt: null,
    cancelledAt: null,
    cancelReason: null,
    updatedAt: now,
  };

  return deps.repo.create(insertRow);
}

export async function updateOrderService(
  deps: OrdersServiceDeps,
  id: string,
  input: UpdateOrderInput,
) {
  const order = await deps.repo.getById(id);
  if (!order) throw new NotFoundError('Order not found');
  assertCanMutateOrder(deps.actor, order);

  if (order.status !== 'draft' && order.status !== 'deposited') {
    throw new BadRequestError(`Cannot update order in status "${order.status}"`);
  }

  const patch: Record<string, unknown> = { updatedAt: Date.now() };
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.paymentMethod !== undefined) patch.paymentMethod = input.paymentMethod;
  if (input.depositAmount !== undefined) {
    patch.depositAmount = input.depositAmount;
    patch.remainingAmount = Math.max(0, order.finalPrice - input.depositAmount);
  }

  await deps.repo.update(id, patch);
  return deps.repo.getById(id);
}

export async function depositOrderService(
  deps: OrdersServiceDeps,
  id: string,
  input: DepositInput,
) {
  const order = await deps.repo.getById(id);
  if (!order) throw new NotFoundError('Order not found');
  assertCanMutateOrder(deps.actor, order);

  if (!canTransitionOrder(order.status as OrderStatus, 'deposited')) {
    throw new BadRequestError(`Cannot deposit order in status "${order.status}"`);
  }

  if (input.depositAmount > order.finalPrice) {
    throw new BadRequestError('Deposit amount cannot exceed final price');
  }

  const now = Date.now();
  await deps.repo.update(id, {
    status: 'deposited',
    depositAmount: input.depositAmount,
    remainingAmount: Math.max(0, order.finalPrice - input.depositAmount),
    paymentMethod: input.paymentMethod ?? order.paymentMethod,
    depositedAt: now,
    updatedAt: now,
  });
  return deps.repo.getById(id);
}

export async function deliverOrderService(
  deps: OrdersServiceDeps,
  id: string,
  input: DeliverInput,
) {
  const order = await deps.repo.getById(id);
  if (!order) throw new NotFoundError('Order not found');
  assertCanMutateOrder(deps.actor, order);

  if (!canTransitionOrder(order.status as OrderStatus, 'delivered')) {
    throw new BadRequestError(`Cannot deliver order in status "${order.status}"`);
  }

  if (!input.vin || input.vin.trim() === '') {
    throw new BadRequestError('VIN is required for delivery');
  }

  // 1. Deduct variant inventory
  await applySaleDeductionService(
    { repo: deps.inventoryRepo, actor: deps.actor },
    { itemType: 'vehicle_variant', itemId: order.variantId, branchId: order.branchId, qty: 1, refLeadId: order.leadId },
  );

  // 2. Deduct gift bundle accessories
  const applied = JSON.parse(order.appliedPolicies ?? '[]') as Array<{ kind: string; payload: any }>;
  for (const p of applied) {
    if (p.kind === 'gift_bundle') {
      await applyGiftBundleDeduction({
        inventoryRepo: deps.inventoryRepo,
        actor: deps.actor,
        policyPayload: p.payload,
        branchId: order.branchId,
        refLeadId: order.leadId,
      });
    }
  }

  const now = Date.now();

  // 3. Update order
  await deps.repo.update(id, {
    status: 'delivered',
    vin: input.vin.trim(),
    deliveredAt: now,
    updatedAt: now,
  });

  // 4. Update lead.status = 'purchased'
  await deps.db
    .update(leads)
    .set({
      status: 'purchased',
      lastStatusAt: now,
      closedAt: now,
      updatedAt: now,
    })
    .where(eq(leads.id, order.leadId));

  // 5. Update customer.hasPurchased = true
  await deps.db
    .update(customers)
    .set({ hasPurchased: true, updatedAt: now })
    .where(eq(customers.id, order.customerId));

  return deps.repo.getById(id);
}

export async function completeOrderService(deps: OrdersServiceDeps, id: string) {
  const order = await deps.repo.getById(id);
  if (!order) throw new NotFoundError('Order not found');
  assertCanMutateOrder(deps.actor, order);

  if (!canTransitionOrder(order.status as OrderStatus, 'completed')) {
    throw new BadRequestError(`Cannot complete order in status "${order.status}"`);
  }

  const now = Date.now();
  await deps.repo.update(id, { status: 'completed', completedAt: now, updatedAt: now });
  return deps.repo.getById(id);
}

export async function cancelOrderService(
  deps: OrdersServiceDeps,
  id: string,
  input: CancelInput,
) {
  const order = await deps.repo.getById(id);
  if (!order) throw new NotFoundError('Order not found');
  assertCanMutateOrder(deps.actor, order);

  if (!canTransitionOrder(order.status as OrderStatus, 'cancelled')) {
    throw new BadRequestError(`Cannot cancel order in status "${order.status}"`);
  }

  const now = Date.now();
  await deps.repo.update(id, {
    status: 'cancelled',
    cancelledAt: now,
    cancelReason: input.reason ?? null,
    updatedAt: now,
  });
  return deps.repo.getById(id);
}

export async function convertQuoteToOrderService(
  deps: OrdersServiceDeps,
  quoteId: string,
) {
  const quote = await deps.quotesRepo.getById(quoteId);
  if (!quote) throw new NotFoundError('Quote not found');
  if (quote.status !== 'accepted') {
    throw new BadRequestError('Quote must be accepted to convert to an order');
  }

  // Uniqueness check
  const existing = await deps.repo.getByQuoteId(quoteId);
  if (existing) throw new BadRequestError('An order already exists for this quote');

  const lead = await deps.db.query.leads.findFirst({ where: eq(leads.id, quote.leadId) });
  if (!lead) throw new NotFoundError('Lead not found');
  const branch = await deps.db.query.branches.findFirst({ where: eq(branches.id, quote.branchId) });
  if (!branch) throw new NotFoundError('Branch not found');

  const now = Date.now();
  const id = newId();
  const code = `DH-${branch.code.toUpperCase()}-${id.slice(-6).toUpperCase()}`;

  const insertRow: OrderInsert = {
    id,
    code,
    quoteId,
    leadId: quote.leadId,
    customerId: lead.customerId,
    variantId: quote.variantId,
    branchId: quote.branchId,
    assignedSaleId: lead.assignedSaleId ?? deps.actor.id,
    status: 'draft',
    basePrice: quote.basePrice,
    totalDiscount: quote.totalDiscount,
    tradeInValue: quote.tradeInValue,
    finalPrice: quote.finalPrice,
    depositAmount: 0,
    remainingAmount: quote.finalPrice,
    paymentMethod: null,
    giftItems: quote.giftItems,
    appliedPolicies: quote.appliedPolicies,
    vin: null,
    notes: null,
    createdBy: deps.actor.id,
    createdAt: now,
    depositedAt: null,
    deliveredAt: null,
    completedAt: null,
    cancelledAt: null,
    cancelReason: null,
    updatedAt: now,
  };

  return deps.repo.create(insertRow);
}

/** Cron entry: auto-cancel draft orders older than cutoff. Returns count. */
export async function autoCancelStaleDraftsService(
  deps: { repo: ReturnType<typeof createOrdersRepo> },
  cutoff: number,
): Promise<number> {
  return deps.repo.cancelStaleDrafts(cutoff);
}
