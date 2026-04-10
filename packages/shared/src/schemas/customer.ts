import { z } from 'zod';
import { idSchema, phoneSchema } from './common.js';

export const customerSchema = z.object({
  id: idSchema,
  phone: z.string(), // already normalized in DB
  fullName: z.string().nullable(),
  area: z.string().nullable(),
  notes: z.string().nullable(),
  firstSeenAt: z.number(),
  lastSeenAt: z.number(),
  totalLeads: z.number().int().nonnegative(),
  hasPurchased: z.boolean(),
});
export type Customer = z.infer<typeof customerSchema>;

export const lookupByPhoneInputSchema = z.object({
  phone: phoneSchema,
});
