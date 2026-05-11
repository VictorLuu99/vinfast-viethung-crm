import { newId } from '@crm/shared/utils/ulid';
import {
  validatePayload,
  type CreatePolicyInput,
  type UpdatePolicyInput,
  type PolicyKind,
  type GiftBundlePayload,
  type ItemType,
} from '@crm/shared';
import { BadRequestError, NotFoundError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import { assertCanWriteBranchScope, readScope } from './access.js';
import type { createPricePoliciesRepo } from './repo.js';
import type { createInventoryRepo } from '../inventory/repo.js';
import { applySaleDeductionService } from '../inventory/service.js';

export interface PolicyServiceDeps {
  repo: ReturnType<typeof createPricePoliciesRepo>;
  actor: AuthedUser;
}

export async function listPoliciesService(
  deps: PolicyServiceDeps,
  opts: { kind?: string; active?: boolean; branchId?: string },
) {
  const scope = readScope(deps.actor);
  const effectiveBranch = scope === null ? opts.branchId ?? null : scope;
  // null means: super_admin without explicit filter → no branch filter
  const filter =
    effectiveBranch === null && deps.actor.role === 'super_admin' && !opts.branchId
      ? {}
      : { branchId: effectiveBranch ?? undefined };
  return deps.repo.listPolicies({ ...opts, ...filter });
}

export async function getPolicyDetailService(deps: PolicyServiceDeps, id: string) {
  const policy = await deps.repo.getPolicyById(id);
  if (!policy) throw new NotFoundError('Policy not found');
  const targets = await deps.repo.getTargets(id);
  return { ...policy, targets };
}

export async function createPolicyService(deps: PolicyServiceDeps, input: CreatePolicyInput) {
  // Validate branch scope for actor
  assertCanWriteBranchScope(deps.actor, input.branchId ?? null);

  // Validate kind-specific payload
  let parsedPayload;
  try {
    parsedPayload = validatePayload(input.kind as PolicyKind, input.payload);
  } catch (e) {
    throw new BadRequestError('Invalid payload for kind', { kind: input.kind, error: String(e) });
  }

  // Validate dates
  if (input.endAt <= input.startAt) throw new BadRequestError('endAt must be > startAt');

  const now = Date.now();
  const id = newId();
  await deps.repo.createPolicy({
    id,
    name: input.name,
    description: input.description ?? null,
    kind: input.kind,
    payload: JSON.stringify(parsedPayload),
    startAt: input.startAt,
    endAt: input.endAt,
    branchId: input.branchId ?? null,
    active: input.active ?? true,
    createdBy: deps.actor.id,
    createdAt: now,
    updatedAt: now,
  });

  await deps.repo.insertTargets(
    input.targets.map((t) => ({ policyId: id, itemType: t.itemType, itemId: t.itemId })),
  );

  return getPolicyDetailService(deps, id);
}

export async function updatePolicyService(
  deps: PolicyServiceDeps,
  id: string,
  input: UpdatePolicyInput,
) {
  const existing = await deps.repo.getPolicyById(id);
  if (!existing) throw new NotFoundError('Policy not found');

  // Actor must control the existing branch scope (admin can't edit cross-branch)
  assertCanWriteBranchScope(deps.actor, existing.branchId ?? null);

  // If branchId is changing, verify new scope too
  if (input.branchId !== undefined) {
    assertCanWriteBranchScope(deps.actor, input.branchId);
  }

  const patch: Record<string, unknown> = { updatedAt: Date.now() };
  if (input.name !== undefined) patch.name = input.name;
  if (input.description !== undefined) patch.description = input.description;
  if (input.startAt !== undefined) patch.startAt = input.startAt;
  if (input.endAt !== undefined) patch.endAt = input.endAt;
  if (input.branchId !== undefined) patch.branchId = input.branchId;
  if (input.active !== undefined) patch.active = input.active;
  if (input.payload !== undefined) {
    const kind = (input.kind ?? existing.kind) as PolicyKind;
    let parsed;
    try {
      parsed = validatePayload(kind, input.payload);
    } catch (e) {
      throw new BadRequestError('Invalid payload for kind', { kind, error: String(e) });
    }
    patch.payload = JSON.stringify(parsed);
  }
  if (input.kind !== undefined) patch.kind = input.kind;

  // Validate dates if both ends present after update
  const newStart = input.startAt ?? existing.startAt;
  const newEnd = input.endAt ?? existing.endAt;
  if (newEnd <= newStart) throw new BadRequestError('endAt must be > startAt');

  await deps.repo.updatePolicy(id, patch);

  if (input.targets !== undefined) {
    await deps.repo.deleteTargets(id);
    await deps.repo.insertTargets(
      input.targets.map((t) => ({ policyId: id, itemType: t.itemType, itemId: t.itemId })),
    );
  }

  return getPolicyDetailService(deps, id);
}

export async function deletePolicyService(deps: PolicyServiceDeps, id: string) {
  const existing = await deps.repo.getPolicyById(id);
  if (!existing) throw new NotFoundError('Policy not found');
  assertCanWriteBranchScope(deps.actor, existing.branchId ?? null);
  await deps.repo.deletePolicy(id); // cascade deletes targets
  return { ok: true };
}

export async function listApplicableService(
  deps: PolicyServiceDeps,
  opts: { variantId: string; branchId: string; at?: number },
) {
  const at = opts.at ?? Date.now();
  return deps.repo.listApplicable(opts.variantId, opts.branchId, at);
}

/** TA5: Internal hook for B2 (Đơn hàng) to call when an order with a gift_bundle policy closes. */
export async function applyGiftBundleDeduction(args: {
  inventoryRepo: ReturnType<typeof createInventoryRepo>;
  actor: AuthedUser;
  policyPayload: GiftBundlePayload; // already-parsed
  branchId: string;
  refLeadId: string;
}): Promise<void> {
  const { inventoryRepo, actor, policyPayload, branchId, refLeadId } = args;
  for (const item of policyPayload.items) {
    await applySaleDeductionService(
      { repo: inventoryRepo, actor },
      {
        itemType: 'accessory' as ItemType,
        itemId: item.accessoryId,
        branchId,
        qty: item.qty,
        refLeadId,
      },
    );
  }
}
