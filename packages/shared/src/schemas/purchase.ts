import { z } from 'zod';
import { idSchema } from './common.js';
import { PAYMENT_METHODS } from '../enums.js';

export const closePurchaseInputSchema = z.object({
  vehicleModelId: idSchema,
  color: z.string().min(1).max(50),
  salePrice: z.number().int().positive(),
  paymentMethod: z.enum(PAYMENT_METHODS),
  invoiceNumber: z.string().max(50).nullable().optional(),
  purchasedAt: z.number().int().positive().optional(),
});
export type ClosePurchaseInput = z.infer<typeof closePurchaseInputSchema>;
