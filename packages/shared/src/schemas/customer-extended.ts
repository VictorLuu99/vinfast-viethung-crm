import { z } from 'zod';

export const CUSTOMER_SEGMENTS = ['normal', 'vip'] as const;
export type CustomerSegment = (typeof CUSTOMER_SEGMENTS)[number];

export const customerSegmentSchema = z.enum(CUSTOMER_SEGMENTS);

export const updateCustomerInputSchema = z.object({
  fullName: z.string().min(1).max(200).optional(),
  area: z.string().max(200).nullable().optional(),
  dob: z.number().int().positive().nullable().optional(),
  address: z.string().max(500).nullable().optional(),
  email: z.string().email().nullable().optional(),
  segment: customerSegmentSchema.optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export type UpdateCustomerInput = z.infer<typeof updateCustomerInputSchema>;

export const DOC_TYPES = ['cmnd', 'contract', 'other'] as const;
export type DocType = (typeof DOC_TYPES)[number];

export const docTypeSchema = z.enum(DOC_TYPES);

export const createDocumentInputSchema = z.object({
  type: docTypeSchema,
  url: z.string().url(),
  note: z.string().max(500).nullable().optional(),
});
export type CreateDocumentInput = z.infer<typeof createDocumentInputSchema>;

export const createMaintenanceInputSchema = z.object({
  scheduledAt: z.number().int().positive(),
  km: z.number().int().nonnegative().nullable().optional(),
  notes: z.string().max(1000).nullable().optional(),
});
export type CreateMaintenanceInput = z.infer<typeof createMaintenanceInputSchema>;

export const updateMaintenanceInputSchema = createMaintenanceInputSchema.partial();
export type UpdateMaintenanceInput = z.infer<typeof updateMaintenanceInputSchema>;
