import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

export function useDashboard(params?: { branchId?: string }) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  return useQuery({
    queryKey: ['reports', 'dashboard', params?.branchId ?? 'all'],
    queryFn: () => api.get<any>(`/reports/dashboard?${qp.toString()}`),
    staleTime: 5 * 60 * 1000, // 5 min cache per spec
  });
}

export function useSalesPerformance(params?: { branchId?: string }) {
  const qp = new URLSearchParams();
  if (params?.branchId) qp.set('branchId', params.branchId);
  return useQuery({
    queryKey: ['reports', 'sales-performance', params?.branchId ?? 'all'],
    queryFn: () => api.get<{ sales: any[] }>(`/reports/sales-performance?${qp.toString()}`),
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
    staleTime: 60 * 1000, // 1 min
  });
}
