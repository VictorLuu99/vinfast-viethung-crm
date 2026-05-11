import { z } from 'zod';

export const createAccessoryInputSchema = z.object({
  sku: z.string().min(1).max(50).regex(/^[A-Z0-9-]+$/),
  name: z.string().min(1).max(100),
  category: z.string().max(50).nullable().optional(),
  basePrice: z.number().int().nonnegative(),
  description: z.string().max(500).nullable().optional(),
  sortOrder: z.number().int().nonnegative().default(0),
  active: z.boolean().default(true),
});
export type CreateAccessoryInput = z.infer<typeof createAccessoryInputSchema>;

export const updateAccessoryInputSchema = createAccessoryInputSchema.partial();
export type UpdateAccessoryInput = z.infer<typeof updateAccessoryInputSchema>;
