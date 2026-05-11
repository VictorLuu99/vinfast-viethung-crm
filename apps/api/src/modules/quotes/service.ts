import { newId } from '@crm/shared/utils/ulid';
import {
  canTransition,
  type CreateQuoteInput,
  type UpdateQuoteInput,
  type QuoteStatus,
} from '@crm/shared';
import { eq, inArray } from 'drizzle-orm';
import {
  leads,
  vehicleVariants,
  vehicleModels,
  branches,
  pricePolicies,
  accessories,
  type QuoteRow,
  type QuoteInsert,
} from '@crm/db';
import { BadRequestError, NotFoundError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { AppDb } from '../../lib/db.js';
import { listScope, assertCanMutateQuote, assertCanViewQuote } from './access.js';
import type { createQuotesRepo } from './repo.js';
import { createPricePoliciesRepo } from '../price-policies/repo.js';

export interface QuotesServiceDeps {
  repo: ReturnType<typeof createQuotesRepo>;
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

export async function listQuotesService(
  deps: QuotesServiceDeps,
  opts: { leadId?: string; status?: string; branchId?: string },
): Promise<QuoteRow[]> {
  const scope = listScope(deps.actor);
  const effectiveBranchId =
    deps.actor.role === 'super_admin' || deps.actor.role === 'marketing'
      ? opts.branchId
      : scope.branchId ?? opts.branchId;
  return deps.repo.listQuotes({ ...opts, branchId: effectiveBranchId, createdBy: scope.createdBy });
}

export async function getQuoteService(deps: QuotesServiceDeps, id: string): Promise<QuoteRow> {
  const quote = await deps.repo.getById(id);
  if (!quote) throw new NotFoundError('Quote not found');
  assertCanViewQuote(deps.actor, quote);
  return quote;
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

export async function createQuoteService(deps: QuotesServiceDeps, input: CreateQuoteInput) {
  const { lead, variant, model, branch } = await loadEntities(
    deps.db,
    input.leadId,
    input.variantId,
  );

  // RBAC: sale can only create for own leads, admin for own branch
  if (deps.actor.role === 'sale' && lead.assignedSaleId !== deps.actor.id) {
    throw new NotFoundError('Lead not found');
  }
  if (deps.actor.role === 'admin' && deps.actor.branchId !== lead.branchId) {
    throw new NotFoundError('Lead not found');
  }

  // Load and validate policies
  const policyRows = input.policyIds.length
    ? await deps.db.query.pricePolicies.findMany({
        where: inArray(pricePolicies.id, input.policyIds),
      })
    : [];

  if (policyRows.length !== input.policyIds.length) {
    throw new BadRequestError('Some policies not found');
  }

  // Each policy must be applicable to this variant + branch
  const applicable = await deps.policiesRepo.listApplicable(
    input.variantId,
    lead.branchId!,
    Date.now(),
  );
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

  const now = Date.now();
  const id = newId();
  const validUntil = now + (input.validUntilDays ?? 7) * 86_400_000;

  // Generate code: BG-<BRANCH_CODE>-<6-char-suffix-from-ulid>
  const code = `BG-${branch.code.toUpperCase()}-${id.slice(-6).toUpperCase()}`;

  const insertRow: QuoteInsert = {
    id,
    code,
    leadId: input.leadId,
    variantId: input.variantId,
    branchId: lead.branchId!,
    status: 'draft',
    basePrice: snapshot.basePrice,
    totalDiscount: snapshot.totalDiscount,
    tradeInValue: input.tradeInValue ?? 0,
    finalPrice: snapshot.finalPrice,
    giftItems: snapshot.giftItemsJson,
    appliedPolicies: snapshot.appliedPoliciesJson,
    notes: input.notes ?? null,
    validUntil,
    createdBy: deps.actor.id,
    createdAt: now,
    sentAt: null,
    decidedAt: null,
    updatedAt: now,
  };

  return deps.repo.create(insertRow);
}

export async function updateQuoteService(
  deps: QuotesServiceDeps,
  id: string,
  input: UpdateQuoteInput,
) {
  const quote = await deps.repo.getById(id);
  if (!quote) throw new NotFoundError('Quote not found');
  assertCanMutateQuote(deps.actor, quote);

  if (quote.status !== 'draft') {
    throw new BadRequestError(`Cannot update quote in status "${quote.status}"`);
  }

  const patch: Record<string, unknown> = { updatedAt: Date.now() };
  if (input.notes !== undefined) patch.notes = input.notes;
  if (input.validUntilDays !== undefined) {
    patch.validUntil = quote.createdAt + input.validUntilDays * 86_400_000;
  }

  // If policies or tradeIn changed, recompute snapshot
  if (input.policyIds !== undefined || input.tradeInValue !== undefined) {
    const variant = await deps.db.query.vehicleVariants.findFirst({
      where: eq(vehicleVariants.id, quote.variantId),
    });
    if (!variant) throw new NotFoundError('Variant not found');
    const model = await deps.db.query.vehicleModels.findFirst({
      where: eq(vehicleModels.id, variant.modelId),
    });
    if (!model) throw new NotFoundError('Model not found');

    const policyIds = input.policyIds ?? [];
    const policyRows = policyIds.length
      ? await deps.db.query.pricePolicies.findMany({
          where: inArray(pricePolicies.id, policyIds),
        })
      : [];

    const tradeIn = input.tradeInValue ?? quote.tradeInValue;
    const snapshot = await buildSnapshot(
      deps.db,
      variant.priceOverride,
      model.basePrice,
      policyRows,
      tradeIn,
    );
    patch.basePrice = snapshot.basePrice;
    patch.totalDiscount = snapshot.totalDiscount;
    patch.tradeInValue = tradeIn;
    patch.finalPrice = snapshot.finalPrice;
    patch.giftItems = snapshot.giftItemsJson;
    patch.appliedPolicies = snapshot.appliedPoliciesJson;
  }

  await deps.repo.update(id, patch);
  return deps.repo.getById(id);
}

export async function transitionQuoteService(
  deps: QuotesServiceDeps,
  id: string,
  target: QuoteStatus,
) {
  const quote = await deps.repo.getById(id);
  if (!quote) throw new NotFoundError('Quote not found');
  assertCanMutateQuote(deps.actor, quote);

  if (!canTransition(quote.status as QuoteStatus, target)) {
    throw new BadRequestError(`Cannot transition from "${quote.status}" to "${target}"`);
  }

  const now = Date.now();
  const patch: Record<string, unknown> = { status: target, updatedAt: now };
  if (target === 'sent') patch.sentAt = now;
  if (target === 'accepted' || target === 'rejected') patch.decidedAt = now;

  await deps.repo.update(id, patch);
  return deps.repo.getById(id);
}

export async function deleteQuoteService(deps: QuotesServiceDeps, id: string) {
  const quote = await deps.repo.getById(id);
  if (!quote) throw new NotFoundError('Quote not found');
  assertCanMutateQuote(deps.actor, quote);
  if (quote.status !== 'draft') {
    throw new BadRequestError(`Cannot delete quote in status "${quote.status}"`);
  }
  await deps.repo.delete(id);
  return { ok: true };
}

/** Cron entry: expire all 'sent' quotes whose validUntil < now. Returns count. */
export async function expireDueQuotesService(
  deps: { repo: ReturnType<typeof createQuotesRepo> },
  now: number = Date.now(),
) {
  return deps.repo.expireDue(now);
}
