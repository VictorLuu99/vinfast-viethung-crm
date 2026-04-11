import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface DateParams {
  branchId?: string;
  dateFrom?: number;
  dateTo?: number;
}

export function useDashboard(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'dashboard', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<any>(`/reports/dashboard?${qp.toString()}`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useSalesPerformance(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'sales-performance', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<{ sales: any[] }>(`/reports/sales-performance?${qp.toString()}`),
    staleTime: 5 * 60 * 1000,
  });
}

export function useMarketingPerformance(params?: DateParams) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  if (params?.dateFrom) qp.set('dateFrom', String(params.dateFrom));
  if (params?.dateTo) qp.set('dateTo', String(params.dateTo));
  return useQuery({
    queryKey: ['reports', 'marketing-performance', params?.branchId ?? 'all', params?.dateFrom, params?.dateTo],
    queryFn: () => api.get<{ data: Array<{ userId: string; displayName: string; totalLeads: number }> }>('/reports/marketing-performance?' + qp.toString()),
    staleTime: 5 * 60 * 1000,
  });
}

export function useLeaderboard() {
  return useQuery({
    queryKey: ['reports', 'leaderboard'],
    queryFn: () => api.get<{ sales: any[] }>('/reports/leaderboard'),
    staleTime: 5 * 60 * 1000,
  });
}

export function useFollowUpNeeded() {
  return useQuery({
    queryKey: ['reports', 'follow-up-needed'],
    queryFn: () => api.get<{
      uncontacted: number;
      stale24h: number;
      hot3d: number;
      considering7d: number;
      new14d: number;
    }>('/reports/follow-up-needed'),
    staleTime: 60 * 1000,
  });
}
