import { newId } from '@crm/shared/utils/ulid';
import { BadRequestError, NotFoundError, ConflictError } from '../../lib/errors.js';
import type { LeadsRepo } from './repo.js';
import type { CustomersRepo } from '../customers/repo.js';
import type { UsersRepo } from '../users/repo.js';
import type { AppDb } from '../../lib/db.js';
import type { LeadRow } from '@crm/db';
import {
  assertCanViewLead,
  assertCanEditLeadInfo,
  assertCanChangeStatus,
  assertCanClosePurchase,
  assertCanAssign,
} from './access.js';
import { emitLeadAssigned, emitLeadPurchased, type LeadEventContext } from './events.js';
import { deriveLeadTimestamps } from './leadTimestamps.js';
import type {
  CreateLeadInput,
  ClosePurchaseInput,
  ListLeadsQuery,
  UpdateLeadInfoInput,
} from '@crm/shared/schemas';
import type { AuthedUser } from '../../env.js';

export interface LeadsServiceDeps {
  db: AppDb;
  leadsRepo: LeadsRepo;
  customersRepo: CustomersRepo;
  usersRepo: UsersRepo;
  appUrl?: string;
  /** Optional push fan-out (Web Push channel parallel to Telegram). Tests omit this. */
  pushService?: {
    notifyUser(
      userId: string,
      payload: { title: string; body: string; deepLinkUrl?: string; tag?: string },
    ): Promise<void>;
  };
  /** Cloudflare ExecutionContext for fire-and-forget push fan-out. Optional in tests. */
  executionCtx?: { waitUntil(promise: Promise<unknown>): void };
}

const STATUS_LABEL_VI: Record<string, string> = {
  uncontacted: 'Chưa liên hệ',
  new: 'Đã tiếp nhận',
  no_answer: 'Không bắt máy',
  considering: 'Đang cân nhắc',
  visited: 'Đã ghé showroom',
  closing: 'Đang chốt',
  installment: 'Trả góp',
  deposit: 'Đặt cọc',
  waiting_stock: 'Chờ xe',
  purchased: 'Đã chốt',
  lost: 'Đã mất',
};

function statusLabel(status: string): string {
  return STATUS_LABEL_VI[status] ?? status;
}

/**
 * Validate that a given userId is an active marketing user (or null to clear).
 * Returns the resolved displayName for activity logging. Throws on invalid id.
 */
async function resolveMkt(
  deps: LeadsServiceDeps,
  mktId: string | null,
): Promise<{ id: string | null; name: string | null }> {
  if (!mktId) return { id: null, name: null };
  const mkt = await deps.usersRepo.getById(mktId);
  if (!mkt || mkt.role !== 'marketing' || !mkt.active) {
    throw new BadRequestError('MKT phụ trách không hợp lệ (phải là Marketing đang hoạt động)');
  }
  return { id: mkt.id, name: mkt.displayName };
}

export interface CreateLeadResult {
  lead: LeadRow;
  duplicateWarning: null | {
    customerId: string;
    previousLeads: Array<{
      id: string;
      status: string;
      assignedSaleId: string | null;
      createdAt: number;
    }>;
  };
}

export async function createLeadService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  input: CreateLeadInput,
): Promise<CreateLeadResult> {
  if (!['super_admin', 'admin', 'marketing', 'sale'].includes(actor.role)) {
    throw new BadRequestError('Bạn không có quyền tạo lead');
  }

  // Sale creates leads for themselves — force assign + branch
  let assignToSaleId: string | null = input.assignToSaleId ?? null;
  let inputBranchId: string | null = input.branchId ?? null;
  if (actor.role === 'sale') {
    assignToSaleId = actor.id;
    inputBranchId = actor.branchId;
  }

  if (!assignToSaleId) {
    throw new BadRequestError('Lead phải được gán cho một Sale');
  }

  // Validate MKT phụ trách (sale-created leads cannot self-assign an MKT).
  const mkt =
    actor.role === 'sale'
      ? { id: null, name: null }
      : await resolveMkt(deps, input.assignedMktId ?? null);

  const now = Date.now();

  // Validate assigned sale if provided
  let branchId: string | null = inputBranchId;
  if (assignToSaleId && actor.role !== 'sale') {
    const sale = await deps.usersRepo.getById(assignToSaleId);
    if (!sale || sale.role !== 'sale' || !sale.active) {
      throw new BadRequestError('Sale không hợp lệ (phải là Sale đang hoạt động)');
    }
    branchId = branchId ?? sale.branchId;
    if (actor.role === 'admin' && actor.branchId !== sale.branchId) {
      throw new BadRequestError('Admin không thể gán lead cho Sale ngoài chi nhánh của mình');
    }
  }

  // Upsert customer
  const customerId = input.mergeIntoCustomerId ?? newId();
  const { customer, isNew } = await deps.customersRepo.upsertByPhone(
    input.phone,
    {
      fullName: input.fullName,
      area: input.area ?? null,
      notes: null,
      firstSeenAt: now,
      lastSeenAt: now,
      totalLeads: 0,
      hasPurchased: false,
      createdAt: now,
      updatedAt: now,
    },
    customerId,
  );

  // Build duplicateWarning BEFORE inserting the new lead
  let duplicateWarning: CreateLeadResult['duplicateWarning'] = null;
  if (!isNew && !input.mergeIntoCustomerId) {
    const prior = await deps.customersRepo.listLeadsForCustomer(customer.id);
    duplicateWarning = {
      customerId: customer.id,
      previousLeads: prior.map((l) => ({
        id: l.id,
        status: l.status,
        assignedSaleId: l.assignedSaleId,
        createdAt: l.createdAt,
      })),
    };
  }

  // Status defaults to 'uncontacted' for fresh leads, but may be set for historical imports.
  const status = input.status ?? 'uncontacted';
  const ts = deriveLeadTimestamps({
    status,
    receivedAt: input.receivedAt ?? null,
    assigned: !!assignToSaleId,
    now,
  });

  const leadId = newId();
  const lead = await deps.leadsRepo.insertLead({
    id: leadId,
    customerId: customer.id,
    branchId,
    assignedSaleId: assignToSaleId,
    assignedMktId: mkt.id,
    sourceId: input.sourceId,
    status,
    priority: input.priority,
    shift: input.shift,
    receivedAt: ts.receivedAt,
    assignedAt: ts.assignedAt,
    acceptedAt: ts.acceptedAt,
    lastStatusAt: ts.lastStatusAt,
    saleNote: input.saleNote ?? null,
    adminNote: input.adminNote ?? null,
    coordinatorName: input.coordinatorName ?? null,
    vehicleNote: input.vehicleNote ?? null,
    closedAt: ts.closedAt,
    createdBy: actor.id,
    createdAt: now,
    updatedAt: now,
  });

  await deps.customersRepo.incrementLeadCount(customer.id);

  // Keep customers.hasPurchased consistent when a lead is created directly in a purchased
  // status (e.g. importing historical data). No price data here → no purchases record.
  if (status === 'purchased') {
    await deps.customersRepo.markPurchased(customer.id);
  }

  if (input.vehicleModelIds && input.vehicleModelIds.length > 0) {
    await deps.leadsRepo.insertVehicleInterests(leadId, input.vehicleModelIds);
  }

  // Activities
  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: 'created',
  });

  if (assignToSaleId) {
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'assigned',
      toValue: JSON.stringify({ saleId: assignToSaleId }),
    });
    const ctx: LeadEventContext = {
      db: deps.db,
      actorId: actor.id,
      appUrl: deps.appUrl,
      pushService: deps.pushService,
      executionCtx: deps.executionCtx,
    };
    await emitLeadAssigned(ctx, lead, assignToSaleId);
  }

  if (mkt.id) {
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'mkt_assigned',
      toValue: JSON.stringify({ mktId: mkt.id, name: mkt.name }),
    });
  }

  return { lead, duplicateWarning };
}

export async function assignLeadService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  leadId: string,
  saleId: string,
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanAssign(actor, lead);

  const sale = await deps.usersRepo.getById(saleId);
  if (!sale || sale.role !== 'sale' || !sale.active) {
    throw new BadRequestError('Sale không hợp lệ');
  }
  if (actor.role === 'admin' && actor.branchId !== sale.branchId) {
    throw new BadRequestError('Không thể gán cho Sale ngoài chi nhánh của mình');
  }

  const previousSaleId = lead.assignedSaleId;
  const now = Date.now();
  await deps.leadsRepo.updateLead(leadId, {
    assignedSaleId: saleId,
    branchId: sale.branchId,
    assignedAt: lead.assignedAt ?? now,
    // do NOT change status here — spec 5.1: lead stays uncontacted until /accept
  });

  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: previousSaleId ? 'reassigned' : 'assigned',
    fromValue: previousSaleId ? JSON.stringify({ saleId: previousSaleId }) : null,
    toValue: JSON.stringify({ saleId }),
  });

  const updated = await deps.leadsRepo.getById(leadId);
  const ctx: LeadEventContext = {
    db: deps.db,
    actorId: actor.id,
    appUrl: deps.appUrl,
    pushService: deps.pushService,
    executionCtx: deps.executionCtx,
  };
  if (updated) await emitLeadAssigned(ctx, updated, saleId);
}

export async function acceptLeadService(deps: LeadsServiceDeps, actor: AuthedUser, leadId: string) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  // Only the assigned sale (or super_admin/admin of same branch, or marketing) can accept.
  if (actor.role === 'sale' && actor.id !== lead.assignedSaleId) {
    throw new BadRequestError('Chỉ Sale được gán mới có thể tiếp nhận lead này');
  }
  if (lead.status !== 'uncontacted') {
    throw new BadRequestError(
      `Lead đã ở trạng thái '${statusLabel(lead.status)}' — không thể tiếp nhận`,
    );
  }

  const now = Date.now();
  await deps.leadsRepo.updateLead(leadId, {
    status: 'new',
    acceptedAt: now,
    lastStatusAt: now,
  });

  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: 'accepted',
    fromValue: JSON.stringify({ status: 'uncontacted' }),
    toValue: JSON.stringify({ status: 'new' }),
  });
}

export async function changeStatusService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  leadId: string,
  newStatus: string,
  note: string | null,
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanChangeStatus(actor, lead);

  if (lead.status === newStatus) {
    throw new BadRequestError('Lead đã ở trạng thái này');
  }
  if (lead.status === 'purchased' || lead.status === 'lost') {
    throw new BadRequestError('Không thể đổi trạng thái lead đã đóng');
  }
  if (newStatus === 'purchased') {
    throw new BadRequestError('Dùng "Chốt xe" để chuyển sang đã mua');
  }
  if (newStatus === 'uncontacted') {
    throw new BadRequestError('Không thể quay lại trạng thái Chưa liên hệ');
  }

  const now = Date.now();
  await deps.leadsRepo.updateLead(leadId, {
    status: newStatus,
    lastStatusAt: now,
    saleNote: note ?? lead.saleNote,
    closedAt: newStatus === 'lost' ? now : lead.closedAt,
  });

  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: 'status_changed',
    fromValue: JSON.stringify({ status: lead.status }),
    toValue: JSON.stringify({ status: newStatus }),
    content: note ?? null,
  });
}

export async function addNoteService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  leadId: string,
  content: string,
  type: 'sale' | 'admin',
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');

  if (type === 'sale') {
    assertCanChangeStatus(actor, lead); // same rule as status change
    await deps.leadsRepo.updateLead(leadId, {
      saleNote: content,
      lastStatusAt: Date.now(), // note refreshes stale timer
    });
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'sale_note_added',
      content,
    });
  } else {
    // admin note — canEditLeadInfo applies
    assertCanEditLeadInfo(actor, lead);
    await deps.leadsRepo.updateLead(leadId, { adminNote: content });
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'admin_note_added',
      content,
    });
  }
}

export async function changePriorityService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  leadId: string,
  newPriority: 'hot' | 'warm' | 'cold',
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanEditLeadInfo(actor, lead);

  if (lead.priority === newPriority) return;
  await deps.leadsRepo.updateLead(leadId, { priority: newPriority });
  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId,
    userId: actor.id,
    type: 'priority_changed',
    fromValue: JSON.stringify({ priority: lead.priority }),
    toValue: JSON.stringify({ priority: newPriority }),
  });
}

export async function updateLeadInfoService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  leadId: string,
  patch: UpdateLeadInfoInput,
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanEditLeadInfo(actor, lead);

  // Helper: one audit row per field change.
  const logInfo = (content: string) =>
    deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'info_updated',
      content,
    });

  // Sale reassignment is delegated entirely to assignLeadService (own access check,
  // branch update, activity + Telegram/push emit) — never written into leadPatch here.
  if (patch.assignedSaleId !== undefined && patch.assignedSaleId !== lead.assignedSaleId) {
    await assignLeadService(deps, actor, leadId, patch.assignedSaleId);
  }

  // fullName/area live on the customer table — compare against current to avoid noise.
  if (patch.fullName !== undefined || patch.area !== undefined) {
    const customer = await deps.customersRepo.getById(lead.customerId);
    const custPatch: { fullName?: string; area?: string | null } = {};
    if (patch.fullName !== undefined && patch.fullName !== customer?.fullName) {
      custPatch.fullName = patch.fullName;
      await logInfo('Đổi họ tên');
    }
    if (patch.area !== undefined && patch.area !== (customer?.area ?? null)) {
      custPatch.area = patch.area;
      await logInfo('Đổi khu vực');
    }
    if (Object.keys(custPatch).length > 0) {
      await deps.customersRepo.updateCustomer(lead.customerId, custPatch);
    }
  }

  const leadPatch: Partial<Parameters<typeof deps.leadsRepo.updateLead>[1]> = {};

  if (patch.assignedMktId !== undefined && (patch.assignedMktId ?? null) !== lead.assignedMktId) {
    const mkt = await resolveMkt(deps, patch.assignedMktId ?? null);
    leadPatch.assignedMktId = mkt.id;
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'mkt_assigned',
      fromValue: JSON.stringify({ mktId: lead.assignedMktId }),
      toValue: JSON.stringify({ mktId: mkt.id, name: mkt.name }),
    });
  }

  if (patch.shift !== undefined && patch.shift !== lead.shift) {
    leadPatch.shift = patch.shift;
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'shift_changed',
      fromValue: JSON.stringify({ shift: lead.shift }),
      toValue: JSON.stringify({ shift: patch.shift }),
    });
  }

  if (patch.sourceId !== undefined && patch.sourceId !== lead.sourceId) {
    leadPatch.sourceId = patch.sourceId;
    await logInfo('Đổi nguồn');
  }

  if (patch.priority !== undefined && patch.priority !== lead.priority) {
    leadPatch.priority = patch.priority;
    await deps.leadsRepo.insertActivity({
      id: newId(),
      leadId,
      userId: actor.id,
      type: 'priority_changed',
      fromValue: JSON.stringify({ priority: lead.priority }),
      toValue: JSON.stringify({ priority: patch.priority }),
    });
  }

  if (patch.adminNote !== undefined && (patch.adminNote ?? null) !== lead.adminNote) {
    leadPatch.adminNote = patch.adminNote;
    await logInfo('Đổi ghi chú admin');
  }

  if (patch.saleNote !== undefined && (patch.saleNote ?? null) !== lead.saleNote) {
    leadPatch.saleNote = patch.saleNote;
    await logInfo('Đổi ghi chú sale');
  }

  if (Object.keys(leadPatch).length > 0) {
    await deps.leadsRepo.updateLead(leadId, leadPatch);
  }

  if (patch.vehicleModelIds) {
    await deps.leadsRepo.replaceVehicleInterests(leadId, patch.vehicleModelIds);
    await logInfo('Đổi xe quan tâm');
  }
}

export async function closePurchaseService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  leadId: string,
  input: ClosePurchaseInput,
) {
  const lead = await deps.leadsRepo.getById(leadId);
  if (!lead) throw new NotFoundError('Lead not found');
  assertCanClosePurchase(actor, lead);

  if (lead.status === 'purchased') {
    throw new ConflictError('Lead đã được chốt mua');
  }
  if (lead.status === 'lost') {
    throw new BadRequestError('Không thể chốt mua lead đã mất');
  }

  const now = Date.now();
  const purchasedAt = input.purchasedAt ?? now;

  // D1 sequential writes (no transaction). Status check above mitigates the most common race.
  await deps.leadsRepo.insertPurchase({
    leadId: lead.id,
    vehicleModelId: input.vehicleModelId,
    color: input.color ?? null,
    salePrice: input.salePrice,
    paymentMethod: input.paymentMethod,
    invoiceNumber: input.invoiceNumber ?? null,
    purchasedAt,
    createdBy: actor.id,
  });

  await deps.leadsRepo.updateLead(lead.id, {
    status: 'purchased',
    lastStatusAt: now,
    closedAt: now,
  });

  await deps.customersRepo.markPurchased(lead.customerId);

  await deps.leadsRepo.insertActivity({
    id: newId(),
    leadId: lead.id,
    userId: actor.id,
    type: 'status_changed',
    fromValue: JSON.stringify({ status: lead.status }),
    toValue: JSON.stringify({ status: 'purchased' }),
    content: JSON.stringify({
      vehicleModelId: input.vehicleModelId,
      salePrice: input.salePrice,
      paymentMethod: input.paymentMethod,
    }),
  });

  const updated = await deps.leadsRepo.getById(lead.id);
  const ctx: LeadEventContext = {
    db: deps.db,
    actorId: actor.id,
    appUrl: deps.appUrl,
    pushService: deps.pushService,
    executionCtx: deps.executionCtx,
  };
  if (updated) await emitLeadPurchased(ctx, updated);

  return updated!;
}

export async function listLeadsService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  query: ListLeadsQuery,
) {
  const forceSaleId = actor.role === 'sale' ? actor.id : undefined;
  return deps.leadsRepo.list({
    status: query.status,
    priority: query.priority,
    branchId: query.branchId,
    saleId: query.saleId,
    unassigned: query.unassigned,
    sourceId: query.sourceId,
    mktId: query.mktId,
    shift: query.shift,
    q: query.q,
    dateFrom: query.dateFrom,
    dateTo: query.dateTo,
    sort: query.sort,
    page: query.page,
    pageSize: query.pageSize,
    forceSaleId,
  });
}

export async function getLeadDetailService(
  deps: LeadsServiceDeps,
  actor: AuthedUser,
  leadId: string,
) {
  const detail = await deps.leadsRepo.getLeadDetail(leadId);
  if (!detail) throw new NotFoundError('Lead not found');
  assertCanViewLead(actor, detail.lead);
  const activities = await deps.leadsRepo.listActivities(leadId);
  return { ...detail, activities };
}
