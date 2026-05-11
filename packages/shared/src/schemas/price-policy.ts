import { z } from 'zod';

export const POLICY_KINDS = ['discount', 'gift_bundle', 'trade_in'] as const;
export type PolicyKind = (typeof POLICY_KINDS)[number];
export const policyKindSchema = z.enum(POLICY_KINDS);

// Payload shapes
export const discountPayloadSchema = z.object({
  discountType: z.enum(['percent', 'amount']),
  discountValue: z.number().int().positive(),
});
export type DiscountPayload = z.infer<typeof discountPayloadSchema>;

export const giftBundlePayloadSchema = z.object({
  items: z
    .array(
      z.object({
        accessoryId: z.string().min(1),
        qty: z.number().int().positive(),
      }),
    )
    .min(1),
});
export type GiftBundlePayload = z.infer<typeof giftBundlePayloadSchema>;

export const tradeInPayloadSchema = z
  .object({
    minDeduction: z.number().int().nonnegative(),
    maxDeduction: z.number().int().nonnegative(),
    notes: z.string().max(500).nullable().optional(),
  })
  .refine((v) => v.maxDeduction >= v.minDeduction, {
    message: 'maxDeduction must be >= minDeduction',
    path: ['maxDeduction'],
  });
export type TradeInPayload = z.infer<typeof tradeInPayloadSchema>;

export const policyTargetSchema = z.object({
  itemType: z.enum(['vehicle_model', 'vehicle_variant']),
  itemId: z.string().min(1),
});
export type PolicyTarget = z.infer<typeof policyTargetSchema>;

export const createPolicyInputSchema = z
  .object({
    name: z.string().min(1).max(150),
    description: z.string().max(1000).nullable().optional(),
    kind: policyKindSchema,
    payload: z.unknown(), // validated by kind-specific service
    startAt: z.number().int(),
    endAt: z.number().int(),
    branchId: z.string().nullable().optional(),
    active: z.boolean().default(true),
    targets: z.array(policyTargetSchema).min(1),
  })
  .refine((v) => v.endAt > v.startAt, {
    message: 'endAt must be > startAt',
    path: ['endAt'],
  });
export type CreatePolicyInput = z.infer<typeof createPolicyInputSchema>;

export const updatePolicyInputSchema = createPolicyInputSchema.innerType().partial().extend({
  targets: z.array(policyTargetSchema).optional(),
});
export type UpdatePolicyInput = z.infer<typeof updatePolicyInputSchema>;

/** Validate the payload against the kind's specific schema; throws if invalid. */
export function validatePayload(
  kind: PolicyKind,
  payload: unknown,
): DiscountPayload | GiftBundlePayload | TradeInPayload {
  switch (kind) {
    case 'discount':
      return discountPayloadSchema.parse(payload);
    case 'gift_bundle':
      return giftBundlePayloadSchema.parse(payload);
    case 'trade_in':
      return tradeInPayloadSchema.parse(payload);
  }
}
