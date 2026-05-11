import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type OrderStatus = 'draft' | 'deposited' | 'delivered' | 'completed' | 'cancelled';

export interface Order {
  id: string;
  code: string;
  quoteId: string | null;
  leadId: string;
  customerId: string;
  variantId: string;
  branchId: string;
  assignedSaleId: string;
  status: OrderStatus;
  basePrice: number;
  totalDiscount: number;
  tradeInValue: number;
  finalPrice: number;
  depositAmount: number;
  remainingAmount: number;
  paymentMethod: string | null;
  giftItems: string | null;
  appliedPolicies: string | null;
  vin: string | null;
  notes: string | null;
  createdBy: string;
  createdAt: number;
  depositedAt: number | null;
  deliveredAt: number | null;
  completedAt: number | null;
  cancelledAt: number | null;
  cancelReason: string | null;
  updatedAt: number;
}

export interface CreateOrderBody {
  leadId: string;
  variantId: string;
  policyIds?: string[];
  tradeInValue?: number;
  depositAmount?: number;
  paymentMethod?: string | null;
  notes?: string | null;
  quoteId?: string;
}

export interface UpdateOrderBody {
  depositAmount?: number;
  paymentMethod?: string | null;
  notes?: string | null;
}

export interface DepositOrderBody {
  depositAmount: number;
  paymentMethod?: string;
}

export interface DeliverOrderBody {
  vin: string;
}

export interface CancelOrderBody {
  reason?: string;
}

export const orderKeys = {
  list: (filter: Record<string, string | undefined>) => ['orders', 'list', filter] as const,
  detail: (id: string) => ['orders', 'detail', id] as const,
};

function qs(params: Record<string, string | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return entries.length ? '?' + new URLSearchParams(entries as [string, string][]).toString() : '';
}

export function useOrders(
  filter: {
    leadId?: string;
    status?: string;
    branchId?: string;
    saleId?: string;
    dateFrom?: string;
    dateTo?: string;
  } = {},
) {
  return useQuery({
    queryKey: orderKeys.list(filter),
    queryFn: () => api.get<{ orders: Order[] }>(`/orders${qs(filter)}`),
  });
}

export function useOrder(id: string | null) {
  return useQuery({
    queryKey: orderKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: () => api.get<{ order: Order }>(`/orders/${id}`),
  });
}

export function useCreateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreateOrderBody) => api.post<{ order: Order }>('/orders', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders'] }),
  });
}

export function useUpdateOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & UpdateOrderBody) =>
      api.patch<{ order: Order }>(`/orders/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders'] }),
  });
}

export function useDepositOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & DepositOrderBody) =>
      api.post<{ order: Order }>(`/orders/${id}/deposit`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders'] }),
  });
}

export function useDeliverOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & DeliverOrderBody) =>
      api.post<{ order: Order }>(`/orders/${id}/deliver`, body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['leads'] });
      qc.invalidateQueries({ queryKey: ['inv'] });
    },
  });
}

export function useCompleteOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.post<{ order: Order }>(`/orders/${id}/complete`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders'] }),
  });
}

export function useCancelOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & CancelOrderBody) =>
      api.post<{ order: Order }>(`/orders/${id}/cancel`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['orders'] }),
  });
}

export function useConvertQuoteToOrder() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (quoteId: string) =>
      api.post<{ order: Order }>(`/quotes/${quoteId}/convert-to-order`, {}),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['orders'] });
      qc.invalidateQueries({ queryKey: ['quotes'] });
    },
  });
}
