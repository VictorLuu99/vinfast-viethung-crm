import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';

export interface InventoryItem {
  itemType: 'vehicle_variant' | 'accessory';
  itemId: string;
  branchId: string;
  quantity: number;
  updatedAt: number;
  sku: string | null;
  name: string | null;
  modelId: string | null;
}

export interface Movement {
  id: string;
  itemType: string;
  itemId: string;
  branchId: string;
  delta: number;
  reason: string;
  refType: string | null;
  refId: string | null;
  userId: string;
  note: string | null;
  createdAt: number;
}

export interface Transfer {
  id: string;
  fromBranchId: string;
  toBranchId: string;
  itemType: string;
  itemId: string;
  quantity: number;
  note: string | null;
  createdBy: string;
  createdAt: number;
}

export const invKeys = {
  list: (params: Record<string, string | undefined>) => ['inv', 'list', params] as const,
  movements: (params: Record<string, string | undefined>) => ['inv', 'movements', params] as const,
  transfers: (params: Record<string, string | undefined>) => ['inv', 'transfers', params] as const,
};

function qs(params: Record<string, string | number | undefined>): string {
  const entries = Object.entries(params).filter(([, v]) => v !== undefined && v !== '');
  if (!entries.length) return '';
  return '?' + new URLSearchParams(entries.map(([k, v]) => [k, String(v)])).toString();
}

export function useInventoryList(params: {
  branchId?: string;
  itemType?: string;
  q?: string;
  lowStockThreshold?: number;
}) {
  return useQuery({
    queryKey: invKeys.list(params as Record<string, string | undefined>),
    queryFn: () => api.get<{ items: InventoryItem[] }>(`/inventory${qs(params)}`),
  });
}

export function useAdjustStock() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      itemType: string;
      itemId: string;
      branchId: string;
      delta: number;
      reason: 'manual_in' | 'manual_out' | 'adjustment';
      note?: string;
    }) => api.post('/inventory/adjust', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inv'] });
    },
  });
}

export function useCreateTransfer() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (body: {
      fromBranchId: string;
      toBranchId: string;
      itemType: string;
      itemId: string;
      quantity: number;
      note?: string;
    }) => api.post('/inventory/transfers', body),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['inv'] });
    },
  });
}

export function useMovements(params: {
  branchId?: string;
  itemType?: string;
  itemId?: string;
  reason?: string;
}) {
  return useQuery({
    queryKey: invKeys.movements(params as Record<string, string | undefined>),
    queryFn: () => api.get<{ movements: Movement[] }>(`/inventory/movements${qs(params)}`),
  });
}

export function useTransfers(params: { branchId?: string }) {
  return useQuery({
    queryKey: invKeys.transfers(params as Record<string, string | undefined>),
    queryFn: () => api.get<{ transfers: Transfer[] }>(`/inventory/transfers${qs(params)}`),
  });
}
