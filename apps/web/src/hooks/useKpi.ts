import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { api } from '@/lib/api';
import { currentPeriod } from '@crm/shared';

export interface KpiTarget {
  id: string;
  period: string;
  scope: 'sale' | 'branch';
  scopeId: string;
  metric: 'orders_count' | 'revenue';
  targetValue: number;
  createdBy: string;
  createdAt: number;
  updatedAt: number;
}

export interface KpiProgressItem {
  targetId: string;
  period: string;
  scope: 'sale' | 'branch';
  scopeId: string;
  scopeName: string;
  metric: 'orders_count' | 'revenue';
  targetValue: number;
  actual: number;
  percent: number;
}

export function useTargets(period?: string) {
  const p = period ?? currentPeriod();
  return useQuery({
    queryKey: ['kpi', 'targets', p],
    queryFn: () => api.get<{ targets: KpiTarget[] }>(`/kpi/targets?period=${p}`),
    staleTime: 2 * 60 * 1000,
  });
}

export function useProgress(period?: string, scope?: string, scopeId?: string) {
  const p = period ?? currentPeriod();
  const qp = new URLSearchParams({ period: p });
  if (scope) qp.set('scope', scope);
  if (scopeId) qp.set('scopeId', scopeId);
  return useQuery({
    queryKey: ['kpi', 'progress', p, scope ?? 'all', scopeId ?? 'all'],
    queryFn: () => api.get<{ progress: KpiProgressItem[] }>(`/kpi/progress?${qp.toString()}`),
    staleTime: 2 * 60 * 1000,
  });
}

export function useCreateTarget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (input: {
      period: string;
      scope: 'sale' | 'branch';
      scopeId: string;
      metric: 'orders_count' | 'revenue';
      targetValue: number;
    }) => api.post<{ target: KpiTarget }>('/kpi/targets', input),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kpi'] }),
  });
}

export function useUpdateTarget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, targetValue }: { id: string; targetValue: number }) =>
      api.patch<{ target: KpiTarget }>(`/kpi/targets/${id}`, { targetValue }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kpi'] }),
  });
}

export function useDeleteTarget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => api.delete<{ ok: boolean }>(`/kpi/targets/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['kpi'] }),
  });
}
