import { z } from 'zod';

export const ORDER_STATUSES = ['draft', 'deposited', 'delivered', 'completed', 'cancelled'] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];
export const orderStatusSchema = z.enum(ORDER_STATUSES);

export const createOrderInputSchema = z.object({
  leadId: z.string().min(1),
  variantId: z.string().min(1),
  policyIds: z.array(z.string()).default([]),
  tradeInValue: z.number().int().nonnegative().default(0),
  depositAmount: z.number().int().nonnegative().default(0),
  paymentMethod: z.string().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  quoteId: z.string().optional(),
});
export type CreateOrderInput = z.infer<typeof createOrderInputSchema>;

export const updateOrderInputSchema = z.object({
  depositAmount: z.number().int().nonnegative().optional(),
  paymentMethod: z.string().nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});
export type UpdateOrderInput = z.infer<typeof updateOrderInputSchema>;

export const depositInputSchema = z.object({
  depositAmount: z.number().int().positive(),
  paymentMethod: z.string().optional(),
});
export type DepositInput = z.infer<typeof depositInputSchema>;

export const deliverInputSchema = z.object({
  vin: z.string().min(1).max(50),
});
export type DeliverInput = z.infer<typeof deliverInputSchema>;

export const cancelInputSchema = z.object({
  reason: z.string().max(500).optional(),
});
export type CancelInput = z.infer<typeof cancelInputSchema>;

/** Allowed status transitions for orders. */
const ORDER_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  draft: ['deposited', 'cancelled'],
  deposited: ['delivered', 'cancelled'],
  delivered: ['completed'],
  completed: [],
  cancelled: [],
};

export function canTransitionOrder(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from]?.includes(to) ?? false;
}
