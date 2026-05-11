import { newId } from '@crm/shared/utils/ulid';
import type { AdjustStockInput, CreateTransferInput } from '@crm/shared';
import { AppError, BadRequestError, NotFoundError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { ItemType } from '@crm/shared';
import { assertCanWriteBranch, readScope } from './access.js';
import type { createInventoryRepo } from './repo.js';

export interface InventoryServiceDeps {
  repo: ReturnType<typeof createInventoryRepo>;
  actor: AuthedUser;
}

export async function listInventoryService(
  deps: InventoryServiceDeps,
  opts: { branchId?: string; itemType?: ItemType; q?: string; lowStockThreshold?: number },
) {
  const scope = readScope(deps.actor);
  const effectiveBranch = scope ?? opts.branchId;
  return deps.repo.listJoined({ ...opts, branchId: effectiveBranch });
}

export async function adjustStockService(deps: InventoryServiceDeps, input: AdjustStockInput) {
  assertCanWriteBranch(deps.actor, input.branchId);

  const exists = await deps.repo.itemExists(input.itemType, input.itemId);
  if (!exists) throw new NotFoundError('Item not found');

  const now = Date.now();

  if (input.delta > 0) {
    await deps.repo.upsertIncrement(input.itemType, input.itemId, input.branchId, input.delta, now);
  } else {
    const ok = await deps.repo.tryDecrement(
      input.itemType,
      input.itemId,
      input.branchId,
      -input.delta,
      now,
    );
    if (!ok) {
      const cur = await deps.repo.getRow(input.itemType, input.itemId, input.branchId);
      throw new BadRequestError('Insufficient stock', { available: cur?.quantity ?? 0 });
    }
  }

  await deps.repo.insertMovement({
    id: newId(),
    itemType: input.itemType,
    itemId: input.itemId,
    branchId: input.branchId,
    delta: input.delta,
    reason: input.reason,
    refType: null,
    refId: null,
    userId: deps.actor.id,
    note: input.note ?? null,
    createdAt: now,
  });

  return { ok: true };
}

export async function transferStockService(deps: InventoryServiceDeps, input: CreateTransferInput) {
  assertCanWriteBranch(deps.actor, input.fromBranchId);

  const exists = await deps.repo.itemExists(input.itemType, input.itemId);
  if (!exists) throw new NotFoundError('Item not found');

  const now = Date.now();
  const ok = await deps.repo.tryDecrement(input.itemType, input.itemId, input.fromBranchId, input.quantity, now);
  if (!ok) {
    const cur = await deps.repo.getRow(input.itemType, input.itemId, input.fromBranchId);
    throw new BadRequestError('Insufficient stock', { available: cur?.quantity ?? 0 });
  }

  await deps.repo.upsertIncrement(input.itemType, input.itemId, input.toBranchId, input.quantity, now);

  const transferId = newId();
  await deps.repo.insertTransfer({
    id: transferId,
    fromBranchId: input.fromBranchId,
    toBranchId: input.toBranchId,
    itemType: input.itemType,
    itemId: input.itemId,
    quantity: input.quantity,
    note: input.note ?? null,
    createdBy: deps.actor.id,
    createdAt: now,
  });
  await deps.repo.insertMovement({
    id: newId(), itemType: input.itemType, itemId: input.itemId, branchId: input.fromBranchId,
    delta: -input.quantity, reason: 'transfer_out', refType: 'transfer', refId: transferId,
    userId: deps.actor.id, note: input.note ?? null, createdAt: now,
  });
  await deps.repo.insertMovement({
    id: newId(), itemType: input.itemType, itemId: input.itemId, branchId: input.toBranchId,
    delta: input.quantity, reason: 'transfer_in', refType: 'transfer', refId: transferId,
    userId: deps.actor.id, note: input.note ?? null, createdAt: now,
  });

  return { id: transferId };
}

export async function listMovementsService(deps: InventoryServiceDeps, opts: {
  itemType?: ItemType; itemId?: string; branchId?: string;
  reason?: string; dateFrom?: number; dateTo?: number;
}) {
  const scope = readScope(deps.actor);
  return deps.repo.listMovements({ ...opts, branchId: scope ?? opts.branchId });
}

export async function listTransfersService(deps: InventoryServiceDeps, opts: {
  branchId?: string; dateFrom?: number; dateTo?: number;
}) {
  const scope = readScope(deps.actor);
  return deps.repo.listTransfers({ ...opts, branchId: scope ?? opts.branchId });
}

export async function applySaleDeductionService(
  deps: InventoryServiceDeps,
  input: { itemType: ItemType; itemId: string; branchId: string; qty: number; refLeadId: string },
): Promise<void> {
  const now = Date.now();
  const ok = await deps.repo.tryDecrement(input.itemType, input.itemId, input.branchId, input.qty, now);
  if (!ok) {
    const cur = await deps.repo.getRow(input.itemType, input.itemId, input.branchId);
    throw new AppError(400, 'out_of_stock', 'Insufficient stock for sale', { available: cur?.quantity ?? 0 });
  }
  await deps.repo.insertMovement({
    id: newId(),
    itemType: input.itemType,
    itemId: input.itemId,
    branchId: input.branchId,
    delta: -input.qty,
    reason: 'sale',
    refType: 'lead',
    refId: input.refLeadId,
    userId: deps.actor.id,
    note: null,
    createdAt: now,
  });
}
