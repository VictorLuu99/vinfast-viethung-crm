import { newId } from '@crm/shared/utils/ulid';
import { NotFoundError, ConflictError } from '../../lib/errors.js';
import type { createCatalogRepo } from './repo.js';
import type { CreateVehicleModelInput, UpdateVehicleModelInput, CreateVariantInput, UpdateVariantInput, CreateAccessoryInput, UpdateAccessoryInput } from '@crm/shared';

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

export async function createVariantService(
  deps: CatalogServiceDeps,
  modelId: string,
  input: CreateVariantInput,
) {
  const model = await deps.repo.getVehicleModelById(modelId);
  if (!model) throw new NotFoundError('Vehicle model not found');

  const dupColor = await deps.repo.getVariantByModelColor(modelId, input.color);
  if (dupColor) throw new ConflictError(`Variant for color "${input.color}" already exists`);

  const dupSku = await deps.repo.getVariantBySku(input.sku);
  if (dupSku) throw new ConflictError(`Variant SKU "${input.sku}" already in use`);

  const now = Date.now();
  return deps.repo.createVariant({
    id: newId(),
    modelId,
    color: input.color,
    sku: input.sku,
    priceOverride: input.priceOverride ?? null,
    sortOrder: input.sortOrder ?? 0,
    active: input.active ?? true,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateVariantService(
  deps: CatalogServiceDeps,
  id: string,
  input: UpdateVariantInput,
) {
  const existing = await deps.repo.getVariantById(id);
  if (!existing) throw new NotFoundError('Variant not found');

  if (input.color && input.color !== existing.color) {
    const dup = await deps.repo.getVariantByModelColor(existing.modelId, input.color);
    if (dup) throw new ConflictError(`Variant for color "${input.color}" already exists`);
  }
  if (input.sku && input.sku !== existing.sku) {
    const dup = await deps.repo.getVariantBySku(input.sku);
    if (dup) throw new ConflictError(`Variant SKU "${input.sku}" already in use`);
  }

  await deps.repo.updateVariant(id, { ...input, updatedAt: Date.now() });
}

export async function deleteVariantService(
  deps: CatalogServiceDeps,
  id: string,
): Promise<{ result: 'deleted' | 'deactivated' }> {
  const existing = await deps.repo.getVariantById(id);
  if (!existing) throw new NotFoundError('Variant not found');

  const total = await deps.repo.getInventoryTotal('vehicle_variant', id);
  if (total > 0) {
    await deps.repo.updateVariant(id, { active: false, updatedAt: Date.now() });
    return { result: 'deactivated' };
  }
  await deps.repo.deleteVariant(id);
  return { result: 'deleted' };
}

export async function listVehicleModelsWithVariantsService(deps: CatalogServiceDeps) {
  const models = await deps.repo.listVehicleModels();
  const allVariants = await deps.repo.listAllVariants();
  const byModel = new Map<string, typeof allVariants>();
  for (const v of allVariants) {
    const arr = byModel.get(v.modelId) ?? [];
    arr.push(v);
    byModel.set(v.modelId, arr);
  }
  return models.map((m) => ({ ...m, variants: byModel.get(m.id) ?? [] }));
}

export async function listAccessoriesService(
  deps: CatalogServiceDeps,
  opts: { active?: boolean; q?: string } = {},
) {
  return deps.repo.listAccessories(opts);
}

export async function createAccessoryService(deps: CatalogServiceDeps, input: CreateAccessoryInput) {
  const dup = await deps.repo.getAccessoryBySku(input.sku);
  if (dup) throw new ConflictError(`Accessory SKU "${input.sku}" already in use`);
  const now = Date.now();
  return deps.repo.createAccessory({
    id: newId(),
    sku: input.sku,
    name: input.name,
    category: input.category ?? null,
    basePrice: input.basePrice,
    description: input.description ?? null,
    sortOrder: input.sortOrder ?? 0,
    active: input.active ?? true,
    createdAt: now,
    updatedAt: now,
  });
}

export async function updateAccessoryService(
  deps: CatalogServiceDeps,
  id: string,
  input: UpdateAccessoryInput,
) {
  const existing = await deps.repo.getAccessoryById(id);
  if (!existing) throw new NotFoundError('Accessory not found');
  if (input.sku && input.sku !== existing.sku) {
    const dup = await deps.repo.getAccessoryBySku(input.sku);
    if (dup) throw new ConflictError(`Accessory SKU "${input.sku}" already in use`);
  }
  await deps.repo.updateAccessory(id, { ...input, updatedAt: Date.now() });
}

export async function deleteAccessoryService(
  deps: CatalogServiceDeps,
  id: string,
): Promise<{ result: 'deleted' | 'deactivated' }> {
  const existing = await deps.repo.getAccessoryById(id);
  if (!existing) throw new NotFoundError('Accessory not found');

  const total = await deps.repo.getInventoryTotal('accessory', id);
  if (total > 0) {
    await deps.repo.updateAccessory(id, { active: false, updatedAt: Date.now() });
    return { result: 'deactivated' };
  }
  await deps.repo.deleteAccessory(id);
  return { result: 'deleted' };
}
