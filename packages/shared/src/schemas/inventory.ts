import { z } from 'zod';
import { ITEM_TYPES, INVENTORY_REASONS } from '../enums.js';

export const itemTypeSchema = z.enum(ITEM_TYPES);
export const inventoryReasonSchema = z.enum(INVENTORY_REASONS);

export const adjustStockInputSchema = z.object({
  itemType: itemTypeSchema,
  itemId: z.string().min(1),
  branchId: z.string().min(1),
  delta: z.number().int().refine((n) => n !== 0, 'delta must be != 0'),
  reason: z.enum(['manual_in', 'manual_out', 'adjustment']),
  note: z.string().max(500).nullable().optional(),
});
export type AdjustStockInput = z.infer<typeof adjustStockInputSchema>;

export const createTransferInputSchema = z
  .object({
    fromBranchId: z.string().min(1),
    toBranchId: z.string().min(1),
    itemType: itemTypeSchema,
    itemId: z.string().min(1),
    quantity: z.number().int().positive(),
    note: z.string().max(500).nullable().optional(),
  })
  .refine((v) => v.fromBranchId !== v.toBranchId, {
    message: 'fromBranchId must differ from toBranchId',
    path: ['toBranchId'],
  });
export type CreateTransferInput = z.infer<typeof createTransferInputSchema>;
