import { z } from 'zod';

export const QUOTE_STATUSES = ['draft', 'sent', 'accepted', 'rejected', 'expired'] as const;
export type QuoteStatus = (typeof QUOTE_STATUSES)[number];
export const quoteStatusSchema = z.enum(QUOTE_STATUSES);

export const createQuoteInputSchema = z.object({
  leadId: z.string().min(1),
  variantId: z.string().min(1),
  policyIds: z.array(z.string()).default([]),
  tradeInValue: z.number().int().nonnegative().default(0),
  notes: z.string().max(2000).nullable().optional(),
  validUntilDays: z.number().int().positive().max(90).default(7),
});
export type CreateQuoteInput = z.infer<typeof createQuoteInputSchema>;

export const updateQuoteInputSchema = z.object({
  policyIds: z.array(z.string()).optional(),
  tradeInValue: z.number().int().nonnegative().optional(),
  notes: z.string().max(2000).nullable().optional(),
  validUntilDays: z.number().int().positive().max(90).optional(),
});
export type UpdateQuoteInput = z.infer<typeof updateQuoteInputSchema>;

/** Allowed status transitions. */
const TRANSITIONS: Record<QuoteStatus, QuoteStatus[]> = {
  draft: ['sent', 'rejected'],
  sent: ['accepted', 'rejected', 'expired'],
  accepted: [],
  rejected: [],
  expired: [],
};

export function canTransition(from: QuoteStatus, to: QuoteStatus): boolean {
  return TRANSITIONS[from]?.includes(to) ?? false;
}
