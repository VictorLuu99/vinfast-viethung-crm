import { z } from 'zod';

export const createVariantInputSchema = z.object({
  color: z.string().min(1).max(50),
  sku: z.string().min(1).max(50).regex(/^[A-Z0-9-]+$/, 'SKU must be uppercase A-Z 0-9 -'),
  priceOverride: z.number().int().nonnegative().nullable().optional(),
  sortOrder: z.number().int().nonnegative().default(0),
  active: z.boolean().default(true),
});
export type CreateVariantInput = z.infer<typeof createVariantInputSchema>;

export const updateVariantInputSchema = createVariantInputSchema.partial();
export type UpdateVariantInput = z.infer<typeof updateVariantInputSchema>;
