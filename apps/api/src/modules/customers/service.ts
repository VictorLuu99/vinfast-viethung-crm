import { newId } from '@crm/shared/utils/ulid';
import type { UpdateCustomerInput, CreateDocumentInput, CreateMaintenanceInput, UpdateMaintenanceInput } from '@crm/shared';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../lib/errors.js';
import type { AuthedUser } from '../../env.js';
import type { AppDb } from '../../lib/db.js';
import { assertCanViewCustomer, assertCanMutateCustomer, listScope } from './access.js';
import type { createCustomersRepo } from './repo.js';
import type { createTasksRepo } from '../tasks/repo.js';
import type { TaskInsert } from '@crm/db';

export interface CustomersServiceDeps {
  repo: ReturnType<typeof createCustomersRepo>;
}

export interface CustomersServiceDepsWithActor extends CustomersServiceDeps {
  actor: AuthedUser;
  db: AppDb;
}

// -------------------------------------------------------------------------
// Existing service (kept for backward compat)
// -------------------------------------------------------------------------
export async function findByPhoneService(deps: CustomersServiceDeps, phone: string) {
  const customer = await deps.repo.findByPhone(phone);
  if (!customer) return { customer: null, leads: [] };
  const leads = await deps.repo.listLeadsForCustomer(customer.id);
  return { customer, leads };
}

// -------------------------------------------------------------------------
// C2: List
// -------------------------------------------------------------------------
export async function listCustomersService(
  deps: CustomersServiceDepsWithActor,
  opts: { q?: string; segment?: string; hasPurchased?: boolean; branchId?: string },
) {
  const scope = listScope(deps.actor);

  let effectiveBranchId: string | undefined;
  let saleId: string | undefined;

  if (scope.scope === 'all') {
    effectiveBranchId = opts.branchId;
  } else if (scope.scope === 'branch') {
    effectiveBranchId = scope.branchId;
  } else {
    saleId = scope.saleId;
  }

  return deps.repo.listCustomers({
    q: opts.q,
    segment: opts.segment,
    hasPurchased: opts.hasPurchased,
    branchId: effectiveBranchId,
    saleId,
  });
}

// -------------------------------------------------------------------------
// C2: Get with sub-resources
// -------------------------------------------------------------------------
export async function getCustomerService(deps: CustomersServiceDepsWithActor, id: string) {
  const customer = await deps.repo.getById(id);
  if (!customer) throw new NotFoundError('Customer not found');
  await assertCanViewCustomer(deps.actor, id, deps.db);

  const [customerLeads, customerOrders, documents, maintenance] = await Promise.all([
    deps.repo.listLeadsForCustomer(id),
    deps.repo.listOrdersForCustomer(id),
    deps.repo.listDocuments(id),
    deps.repo.listMaintenance(id),
  ]);

  return { customer, leads: customerLeads, orders: customerOrders, documents, maintenance };
}

// -------------------------------------------------------------------------
// C2: Update customer
// -------------------------------------------------------------------------
export async function updateCustomerService(
  deps: CustomersServiceDepsWithActor,
  id: string,
  input: UpdateCustomerInput,
) {
  const customer = await deps.repo.getById(id);
  if (!customer) throw new NotFoundError('Customer not found');
  await assertCanMutateCustomer(deps.actor, id, deps.db);

  await deps.repo.updateCustomer(id, {
    fullName: input.fullName,
    area: input.area ?? undefined,
    dob: input.dob ?? undefined,
    address: input.address ?? undefined,
    email: input.email ?? undefined,
    segment: input.segment,
    notes: input.notes ?? undefined,
  });

  return deps.repo.getById(id);
}

// -------------------------------------------------------------------------
// C2: Document services
// -------------------------------------------------------------------------
export async function listDocumentsService(deps: CustomersServiceDepsWithActor, customerId: string) {
  const customer = await deps.repo.getById(customerId);
  if (!customer) throw new NotFoundError('Customer not found');
  await assertCanViewCustomer(deps.actor, customerId, deps.db);
  return deps.repo.listDocuments(customerId);
}

export async function createDocumentService(
  deps: CustomersServiceDepsWithActor,
  customerId: string,
  input: CreateDocumentInput,
) {
  const customer = await deps.repo.getById(customerId);
  if (!customer) throw new NotFoundError('Customer not found');
  await assertCanMutateCustomer(deps.actor, customerId, deps.db);

  const now = Date.now();
  const doc = await deps.repo.createDocument({
    id: newId(),
    customerId,
    type: input.type,
    url: input.url,
    note: input.note ?? null,
    createdBy: deps.actor.id,
    createdAt: now,
  });
  return doc;
}

export async function deleteDocumentService(
  deps: CustomersServiceDepsWithActor,
  customerId: string,
  docId: string,
) {
  const customer = await deps.repo.getById(customerId);
  if (!customer) throw new NotFoundError('Customer not found');

  const doc = await deps.repo.getDocumentById(docId);
  if (!doc) throw new NotFoundError('Document not found');
  if (doc.customerId !== customerId) throw new NotFoundError('Document not found');

  // Only creator or admin/super_admin can delete
  if (
    deps.actor.role !== 'super_admin' &&
    deps.actor.role !== 'admin' &&
    doc.createdBy !== deps.actor.id
  ) {
    throw new ForbiddenError('Cannot delete this document');
  }

  await deps.repo.deleteDocument(docId);
}

// -------------------------------------------------------------------------
// C2: Maintenance services
// -------------------------------------------------------------------------
export async function listMaintenanceService(
  deps: CustomersServiceDepsWithActor,
  customerId: string,
) {
  const customer = await deps.repo.getById(customerId);
  if (!customer) throw new NotFoundError('Customer not found');
  await assertCanViewCustomer(deps.actor, customerId, deps.db);
  return deps.repo.listMaintenance(customerId);
}

export async function createMaintenanceService(
  deps: CustomersServiceDepsWithActor,
  customerId: string,
  input: CreateMaintenanceInput,
) {
  const customer = await deps.repo.getById(customerId);
  if (!customer) throw new NotFoundError('Customer not found');
  await assertCanMutateCustomer(deps.actor, customerId, deps.db);

  const now = Date.now();
  return deps.repo.createMaintenance({
    id: newId(),
    customerId,
    scheduledAt: input.scheduledAt,
    km: input.km ?? null,
    notes: input.notes ?? null,
    completedAt: null,
    completedBy: null,
    taskGeneratedAt: null,
    createdBy: deps.actor.id,
    createdAt: now,
  });
}

export async function updateMaintenanceService(
  deps: CustomersServiceDepsWithActor,
  customerId: string,
  maintId: string,
  input: UpdateMaintenanceInput,
) {
  const customer = await deps.repo.getById(customerId);
  if (!customer) throw new NotFoundError('Customer not found');

  const maint = await deps.repo.getMaintenanceById(maintId);
  if (!maint) throw new NotFoundError('Maintenance entry not found');
  if (maint.customerId !== customerId) throw new NotFoundError('Maintenance entry not found');
  if (maint.completedAt) throw new BadRequestError('Cannot update a completed maintenance entry');

  // Only creator or admin/super_admin can update
  if (
    deps.actor.role !== 'super_admin' &&
    deps.actor.role !== 'admin' &&
    maint.createdBy !== deps.actor.id
  ) {
    throw new ForbiddenError('Cannot update this maintenance entry');
  }

  await deps.repo.updateMaintenance(maintId, {
    scheduledAt: input.scheduledAt,
    km: input.km ?? undefined,
    notes: input.notes ?? undefined,
  });

  return deps.repo.getMaintenanceById(maintId);
}

export async function completeMaintenanceService(
  deps: CustomersServiceDepsWithActor,
  customerId: string,
  maintId: string,
) {
  const customer = await deps.repo.getById(customerId);
  if (!customer) throw new NotFoundError('Customer not found');
  await assertCanMutateCustomer(deps.actor, customerId, deps.db);

  const maint = await deps.repo.getMaintenanceById(maintId);
  if (!maint) throw new NotFoundError('Maintenance entry not found');
  if (maint.customerId !== customerId) throw new NotFoundError('Maintenance entry not found');
  if (maint.completedAt) throw new BadRequestError('Maintenance entry already completed');

  const now = Date.now();
  await deps.repo.updateMaintenance(maintId, {
    completedAt: now,
    completedBy: deps.actor.id,
  });

  return deps.repo.getMaintenanceById(maintId);
}

export async function deleteMaintenanceService(
  deps: CustomersServiceDepsWithActor,
  customerId: string,
  maintId: string,
) {
  const customer = await deps.repo.getById(customerId);
  if (!customer) throw new NotFoundError('Customer not found');

  const maint = await deps.repo.getMaintenanceById(maintId);
  if (!maint) throw new NotFoundError('Maintenance entry not found');
  if (maint.customerId !== customerId) throw new NotFoundError('Maintenance entry not found');
  if (maint.completedAt) throw new BadRequestError('Cannot delete a completed maintenance entry');

  // Only creator or admin/super_admin can delete
  if (
    deps.actor.role !== 'super_admin' &&
    deps.actor.role !== 'admin' &&
    maint.createdBy !== deps.actor.id
  ) {
    throw new ForbiddenError('Cannot delete this maintenance entry');
  }

  await deps.repo.deleteMaintenance(maintId);
}

// -------------------------------------------------------------------------
// C2: Cron — generate maintenance tasks
// -------------------------------------------------------------------------
export interface GenerateMaintenanceDeps {
  customersRepo: ReturnType<typeof createCustomersRepo>;
  tasksRepo: ReturnType<typeof createTasksRepo>;
  db: AppDb;
}

export async function generateMaintenanceTasksService(
  deps: GenerateMaintenanceDeps,
  now: number,
): Promise<number> {
  const dueMaintenance = await deps.customersRepo.selectDueMaintenance(now);
  if (!dueMaintenance.length) return 0;

  // Find system user (first super_admin)
  const systemUser = await deps.customersRepo.findFirstSuperAdmin();
  if (!systemUser) {
    console.warn('[generateMaintenanceTasksService] No super_admin found, skipping maintenance task generation');
    return 0;
  }

  let count = 0;
  for (const maint of dueMaintenance) {
    if (!maint.assignedSaleId) continue;

    const taskInsert: TaskInsert = {
      id: newId(),
      type: 'other',
      title: `Bảo dưỡng định kỳ - ${maint.customerFullName ?? maint.customerPhone}`,
      description: `KM: ${maint.km ?? 'n/a'}, ghi chú: ${maint.notes ?? '-'}`,
      status: 'pending',
      dueAt: maint.scheduledAt,
      assignedTo: maint.assignedSaleId,
      relatedLeadId: null,
      relatedOrderId: null,
      relatedCustomerId: maint.customerId,
      branchId: maint.branchId,
      notifiedAt: null,
      doneAt: null,
      cancelledAt: null,
      createdBy: systemUser.id,
      createdAt: now,
      updatedAt: now,
    };

    await deps.tasksRepo.create(taskInsert);
    await deps.customersRepo.markMaintenanceTaskGenerated(maint.id, now);
    count++;
  }

  return count;
}
