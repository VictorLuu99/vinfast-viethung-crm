import { z } from 'zod';

export const createVehicleModelInputSchema = z.object({
  name: z.string().min(1).max(100),
  category: z.enum(['scooter', 'motorbike']).nullable().optional(),
  basePrice: z.number().int().nonnegative().nullable().optional(),
  sortOrder: z.number().int().nonnegative().default(0),
});
export type CreateVehicleModelInput = z.infer<typeof createVehicleModelInputSchema>;

export const updateVehicleModelInputSchema = createVehicleModelInputSchema.partial();
export type UpdateVehicleModelInput = z.infer<typeof updateVehicleModelInputSchema>;
