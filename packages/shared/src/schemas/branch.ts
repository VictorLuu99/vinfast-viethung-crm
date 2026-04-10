import { z } from 'zod';
import { idSchema } from './common.js';

export const branchSchema = z.object({
  id: idSchema,
  code: z.string().min(2).max(10),
  name: z.string().min(1).max(100),
  address: z.string().max(200).nullable(),
  telegramGroupId: z.string().nullable(),
  active: z.boolean(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Branch = z.infer<typeof branchSchema>;

export const createBranchInputSchema = branchSchema
  .omit({
    id: true,
    createdAt: true,
    updatedAt: true,
    active: true,
  })
  .extend({ active: z.boolean().default(true) });
