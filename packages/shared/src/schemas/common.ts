import { z } from 'zod';
import { normalizePhone } from '../utils/phone.js';

export const idSchema = z.string().min(1).max(32);

/** Accepts any VN phone format and transforms to +84 canonical. */
export const phoneSchema = z.string().transform((val, ctx) => {
  try {
    return normalizePhone(val);
  } catch (e) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: e instanceof Error ? e.message : 'Invalid phone',
    });
    return z.NEVER;
  }
});

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
export type Pagination = z.infer<typeof paginationSchema>;

export const timestampSchema = z.number().int().nonnegative();
