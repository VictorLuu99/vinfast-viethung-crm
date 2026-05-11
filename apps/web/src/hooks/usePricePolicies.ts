import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export type PolicyKind = 'discount' | 'gift_bundle' | 'trade_in';
export type TargetType = 'vehicle_model' | 'vehicle_variant';

export interface PricePolicy {
  id: string;
  name: string;
  description: string | null;
  kind: PolicyKind;
  payload: string; // JSON; client parses
  startAt: number;
  endAt: number;
  branchId: string | null;
  active: boolean;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface PolicyTarget {
  policyId: string;
  itemType: TargetType;
  itemId: string;
}

export interface PolicyDetail extends PricePolicy {
  targets: PolicyTarget[];
}

export interface DiscountPayload {
  discountType: 'percent' | 'amount';
  discountValue: number;
}

export interface GiftBundlePayload {
  items: { accessoryId: string; qty: number }[];
}

export interface TradeInPayload {
  minDeduction: number;
  maxDeduction: number;
  notes?: string | null;
}

export interface CreatePolicyBody {
  name: string;
  description?: string | null;
  kind: PolicyKind;
  payload: DiscountPayload | GiftBundlePayload | TradeInPayload;
  startAt: number;
  endAt: number;
  branchId: string | null;
  active?: boolean;
  targets: { itemType: TargetType; itemId: string }[];
}

export const policyKeys = {
  list: (filter: Record<string, string | undefined>) => ['price-policies', 'list', filter] as const,
  detail: (id: string) => ['price-policies', 'detail', id] as const,
};

function qs(params: Record<string, string | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  return entries.length ? '?' + new URLSearchParams(entries as [string, string][]).toString() : '';
}

export function usePricePolicies(filter: { kind?: string; active?: string; branchId?: string } = {}) {
  return useQuery({
    queryKey: policyKeys.list(filter),
    queryFn: () => api.get<{ policies: PricePolicy[] }>(`/price-policies${qs(filter)}`),
  });
}

export function usePricePolicy(id: string | null) {
  return useQuery({
    queryKey: policyKeys.detail(id ?? ''),
    enabled: !!id,
    queryFn: () => api.get<{ policy: PolicyDetail }>(`/price-policies/${id}`),
  });
}

export function useCreatePolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: CreatePolicyBody) => api.post('/price-policies', body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['price-policies'] }),
  });
}

export function useUpdatePolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, ...body }: { id: string } & Partial<CreatePolicyBody>) =>
      api.patch(`/price-policies/${id}`, body),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['price-policies'] }),
  });
}

export function useDeletePolicy() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete(`/price-policies/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['price-policies'] }),
  });
}

/** Parse server-stored payload string into kind-specific shape. */
export function parsePayload(p: PricePolicy): DiscountPayload | GiftBundlePayload | TradeInPayload {
  return JSON.parse(p.payload);
}
