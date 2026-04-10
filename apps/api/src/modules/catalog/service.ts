import { newId } from '@crm/shared/utils/ulid';
import { NotFoundError, ConflictError } from '../../lib/errors.js';
import type { createCatalogRepo } from './repo.js';
import type { CreateVehicleModelInput, UpdateVehicleModelInput } from '@crm/shared';

export interface CatalogServiceDeps {
  repo: ReturnType<typeof createCatalogRepo>;
}

export async function listVehicleModelsService(deps: CatalogServiceDeps) {
  return deps.repo.listVehicleModels();
}

export async function createVehicleModelService(
  deps: CatalogServiceDeps,
  input: CreateVehicleModelInput,
) {
  const existing = await deps.repo.getVehicleModelByName(input.name);
  if (existing) throw new ConflictError(`Vehicle model "${input.name}" already exists`);

  return deps.repo.createVehicleModel({
    id: newId(),
    name: input.name,
    category: input.category ?? null,
    basePrice: input.basePrice ?? null,
    active: true,
    sortOrder: input.sortOrder ?? 0,
  });
}

export async function updateVehicleModelService(
  deps: CatalogServiceDeps,
  id: string,
  input: UpdateVehicleModelInput,
) {
  const existing = await deps.repo.getVehicleModelById(id);
  if (!existing) throw new NotFoundError('Vehicle model not found');

  if (input.name && input.name !== existing.name) {
    const dup = await deps.repo.getVehicleModelByName(input.name);
    if (dup) throw new ConflictError(`Vehicle model "${input.name}" already exists`);
  }

  await deps.repo.updateVehicleModel(id, input);
}

export async function toggleVehicleModelActiveService(
  deps: CatalogServiceDeps,
  id: string,
) {
  const existing = await deps.repo.getVehicleModelById(id);
  if (!existing) throw new NotFoundError('Vehicle model not found');

  await deps.repo.updateVehicleModel(id, { active: !existing.active });
  return { active: !existing.active };
}
