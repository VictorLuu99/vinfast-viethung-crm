import { z } from 'zod';
import { idSchema, phoneSchema, paginationSchema } from './common.js';
import { LEAD_STATUSES, PRIORITIES, SHIFTS } from '../enums.js';

export const leadStatusSchema = z.enum(LEAD_STATUSES);
export const prioritySchema = z.enum(PRIORITIES);
export const shiftSchema = z.enum(SHIFTS);

export const leadSchema = z.object({
  id: idSchema,
  customerId: idSchema,
  branchId: idSchema.nullable(),
  assignedSaleId: idSchema.nullable(),
  assignedMktId: idSchema.nullable(),
  sourceId: idSchema.nullable(),
  status: leadStatusSchema,
  priority: prioritySchema,
  shift: shiftSchema,
  receivedAt: z.number(),
  assignedAt: z.number().nullable(),
  acceptedAt: z.number().nullable(),
  lastStatusAt: z.number(),
  saleNote: z.string().nullable(),
  adminNote: z.string().nullable(),
  closedAt: z.number().nullable(),
  createdBy: idSchema,
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Lead = z.infer<typeof leadSchema>;

export const createLeadInputSchema = z.object({
  phone: phoneSchema,
  fullName: z.string().min(1).max(100),
  area: z.string().max(100).nullable().optional(),
  sourceId: idSchema,
  vehicleModelIds: z.array(idSchema).default([]),
  priority: prioritySchema.default('warm'),
  adminNote: z.string().max(2000).nullable().optional(),
  saleNote: z.string().max(2000).nullable().optional(),
  /** Optional initial status — for importing historical data. Defaults to 'uncontacted'. */
  status: leadStatusSchema.optional(),
  /** Optional received-at timestamp (ms epoch) — for importing historical data. Defaults to now. */
  receivedAt: z.number().int().positive().optional(),
  /** Người MKT/điều phối (cột "PHÂN CÔNG"). */
  coordinatorName: z.string().max(100).nullable().optional(),
  /** Xe quan tâm dạng free-text không khớp danh mục (cột "XE QUAN TÂM"). */
  vehicleNote: z.string().max(500).nullable().optional(),
  assignToSaleId: idSchema.nullable().optional(),
  /** MKT phụ trách (FK user role=marketing). */
  assignedMktId: idSchema.nullable().optional(),
  /** Ca tiếp nhận: 'day' | 'night'. Mặc định 'day'. */
  shift: shiftSchema.default('day'),
  branchId: idSchema.nullable().optional(), // derived from assignee if not provided
  /** When client has seen a duplicate warning, they pass the existing customerId here to merge history */
  mergeIntoCustomerId: idSchema.nullable().optional(),
});
export type CreateLeadInput = z.infer<typeof createLeadInputSchema>;

export const updateLeadInfoInputSchema = z.object({
  fullName: z.string().min(1).max(100).optional(),
  area: z.string().max(100).nullable().optional(),
  sourceId: idSchema.optional(),
  vehicleModelIds: z.array(idSchema).optional(),
  priority: prioritySchema.optional(),
  adminNote: z.string().max(2000).nullable().optional(),
  saleNote: z.string().max(2000).nullable().optional(),
  /** MKT phụ trách — null gỡ MKT. */
  assignedMktId: idSchema.nullable().optional(),
  /** Ca tiếp nhận. */
  shift: shiftSchema.optional(),
  /** Gán/đổi Sale phụ trách — ủy quyền cho assignLeadService. */
  assignedSaleId: idSchema.optional(),
});
export type UpdateLeadInfoInput = z.infer<typeof updateLeadInfoInputSchema>;

export const assignLeadInputSchema = z.object({ saleId: idSchema });

export const changeStatusInputSchema = z.object({
  status: leadStatusSchema,
  note: z.string().max(2000).nullable().optional(),
});

export const changePriorityInputSchema = z.object({ priority: prioritySchema });

export const addNoteInputSchema = z.object({
  content: z.string().min(1).max(2000),
  type: z.enum(['sale', 'admin']),
});

export const listLeadsQuerySchema = paginationSchema.extend({
  status: leadStatusSchema.optional(),
  priority: prioritySchema.optional(),
  branchId: idSchema.optional(),
  saleId: idSchema.optional(),
  unassigned: z.coerce.boolean().optional(),
  sourceId: idSchema.optional(),
  mktId: idSchema.optional(),
  shift: shiftSchema.optional(),
  q: z.string().max(100).optional(),
  dateFrom: z.coerce.number().optional(),
  dateTo: z.coerce.number().optional(),
  sort: z.enum(['newest', 'oldest', 'stale']).default('newest'),
});
export type ListLeadsQuery = z.infer<typeof listLeadsQuerySchema>;

export const mergeLeadsInputSchema = z.object({
  primaryLeadId: idSchema,
  mergeLeadIds: z.array(idSchema).min(1).max(10),
});
