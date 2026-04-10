import { newId } from '@crm/shared/utils/ulid';
import { NotFoundError } from '../../lib/errors.js';
import type { createBranchesRepo } from './repo.js';

export interface BranchesServiceDeps {
  repo: ReturnType<typeof createBranchesRepo>;
}

export async function listBranchesService(deps: BranchesServiceDeps) {
  return deps.repo.list();
}

export async function createBranchService(
  deps: BranchesServiceDeps,
  input: { code: string; name: string; address?: string | null; telegramGroupId?: string | null },
) {
  const now = Date.now();
  return deps.repo.create({
    id: newId(),
    code: input.code,
    name: input.name,
    address: input.address ?? null,
    telegramGroupId: input.telegramGroupId ?? null,
    active: true,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateBranchService(
  deps: BranchesServiceDeps,
  id: string,
  patch: { name?: string; address?: string | null; telegramGroupId?: string | null; active?: boolean },
) {
  const existing = await deps.repo.getById(id);
  if (!existing) throw new NotFoundError('Branch not found');
  await deps.repo.update(id, patch);
}
